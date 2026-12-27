"""Local-only service for supervised personal Whisper training."""

import base64
import json
import os
import re
import shutil
import threading
import uuid
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path

ORIGIN = os.environ.get("VOICE_TRAINING_ORIGIN", "http://127.0.0.1:18124")
DATA = Path(os.environ.get("VOICE_TRAINING_DIR", Path.home() / ".doccompass" / "voice"))
MAX_BODY = 2 * 1024 * 1024
MIN_SAMPLES = 6
MODEL = "openai/whisper-tiny"
MODEL_REVISION = "169d4a4341b33bc18d8881c4b69c2e104e1cc0af"
status = {"state": "idle", "message": "", "progress": 0}
lock = threading.Lock()
cancel_training = threading.Event()


class TrainingCanceled(Exception):
    pass


def language(value):
    if value not in ("uk", "en"):
        raise ValueError("Unsupported language")
    return value


def samples(lang):
    directory = DATA / language(lang) / "samples"
    if not directory.exists():
        return []
    return sorted(directory.glob("*.json"))


def check_wav(raw):
    with wave.open(BytesIO(raw), "rb") as audio:
        if (audio.getnchannels(), audio.getsampwidth(), audio.getframerate()) != (1, 2, 16000):
            raise ValueError("Expected 16 kHz mono PCM audio")
        frames = audio.getnframes()
        if not 16000 <= frames <= 480000:
            raise ValueError("Audio must be between 1 and 30 seconds")
        if len(audio.readframes(frames)) != frames * 2:
            raise ValueError("Audio is incomplete")


def save_sample(lang, text, encoded):
    lang = language(lang)
    if not isinstance(text, str) or not re.search(r"\w", text) or len(text) > 500:
        raise ValueError("A transcript containing words, up to 500 characters, is required")
    if not isinstance(encoded, str):
        raise ValueError("Audio is required")
    raw = base64.b64decode(encoded, validate=True)
    check_wav(raw)
    directory = DATA / lang / "samples"
    directory.mkdir(parents=True, exist_ok=True)
    if len(samples(lang)) >= 100:
        raise ValueError("The sample limit has been reached")
    name = uuid.uuid4().hex
    wav_path = directory / f"{name}.wav"
    wav_path.write_bytes(raw)
    try:
        (directory / f"{name}.json").write_text(json.dumps({"text": text.strip()}, ensure_ascii=False), encoding="utf-8")
    except OSError:
        wav_path.unlink(missing_ok=True)
        raise


def model_path(lang):
    root = DATA / language(lang)
    pointer = root / "active_model"
    if not pointer.is_file():
        return None
    name = pointer.read_text(encoding="utf-8").strip()
    if not re.fullmatch(r"model-[0-9a-f]{32}", name):
        raise ValueError("Invalid local model reference")
    path = root / name
    return path if (path / "config.json").is_file() else None


def transcribe(lang, encoded):
    import numpy as np
    import torch
    from transformers import WhisperForConditionalGeneration, WhisperProcessor

    path = model_path(lang)
    if path is None:
        raise ValueError("No trained model for this language")
    raw = base64.b64decode(encoded, validate=True)
    check_wav(raw)
    with wave.open(BytesIO(raw), "rb") as audio:
        pcm = np.frombuffer(audio.readframes(audio.getnframes()), dtype="<i2").astype(np.float32) / 32768
    device = "cuda" if torch.cuda.is_available() else "cpu"
    processor = WhisperProcessor.from_pretrained(path, local_files_only=True)
    model = WhisperForConditionalGeneration.from_pretrained(path, local_files_only=True).to(device)
    model.eval()
    inputs = processor.feature_extractor(pcm, sampling_rate=16000, return_tensors="pt", return_attention_mask=True)
    with torch.no_grad():
        result = model.generate(inputs.input_features.to(device), attention_mask=inputs.attention_mask.to(device), language=lang, task="transcribe", max_new_tokens=444)
    return processor.batch_decode(result, skip_special_tokens=True)[0].strip()


def train(lang):
    temporary = DATA / lang / f"model-{uuid.uuid4().hex}"
    try:
        os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
        import numpy as np
        import torch
        from transformers import WhisperForConditionalGeneration, WhisperProcessor

        device = "cuda" if torch.cuda.is_available() else "cpu"
        processor = WhisperProcessor.from_pretrained(MODEL, revision=MODEL_REVISION, token=False, language=lang, task="transcribe")
        model = WhisperForConditionalGeneration.from_pretrained(MODEL, revision=MODEL_REVISION, token=False).to(device)
        if cancel_training.is_set():
            raise TrainingCanceled()
        model.config.use_cache = False
        items = samples(lang)
        if len(items) < MIN_SAMPLES:
            raise ValueError("Not enough recordings")

        def features(path):
            with wave.open(str(path.with_suffix(".wav")), "rb") as audio:
                pcm = np.frombuffer(audio.readframes(audio.getnframes()), dtype="<i2").astype(np.float32) / 32768
            prepared = processor.feature_extractor(pcm, sampling_rate=16000, return_tensors="pt", return_attention_mask=True)
            return prepared.input_features.to(device), prepared.attention_mask.to(device)

        def reference(path):
            return json.loads(path.read_text(encoding="utf-8"))["text"]

        def score(path):
            model.eval()
            with torch.no_grad():
                inputs, mask = features(path)
                predicted = model.generate(inputs, attention_mask=mask, language=lang, task="transcribe", max_new_tokens=444)
            actual = processor.batch_decode(predicted, skip_special_tokens=True)[0]
            return word_error(reference(path), actual)

        evaluation = items[-1]
        before = score(evaluation)
        optimizer = torch.optim.AdamW(model.parameters(), lr=1e-5)
        training_items = items[:-1]
        steps = min(40, len(training_items) * 4)
        model.train()
        for step in range(steps):
            if cancel_training.is_set():
                raise TrainingCanceled()
            path = training_items[step % len(training_items)]
            labels = processor.tokenizer(reference(path), return_tensors="pt").input_ids.to(device)
            if labels[0, 0].item() == model.config.decoder_start_token_id:
                labels = labels[:, 1:]
            if labels.shape[1] > model.config.max_target_positions:
                raise ValueError("Transcript is too long")
            optimizer.zero_grad(set_to_none=True)
            inputs, _mask = features(path)
            loss = model(input_features=inputs, labels=labels).loss
            if not torch.isfinite(loss):
                raise ValueError("Training loss is not finite")
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            status["progress"] = round((step + 1) * 100 / steps)
        after = score(evaluation)
        if cancel_training.is_set():
            raise TrainingCanceled()
        if after >= before:
            status.update(state="no_improvement", message="", before=before, after=after)
            return
        temporary.mkdir(parents=True, exist_ok=False)
        model.save_pretrained(temporary, safe_serialization=True)
        processor.save_pretrained(temporary)
        pointer = DATA / lang / "active_model"
        pending = pointer.with_suffix(".tmp")
        pending.write_text(temporary.name, encoding="utf-8")
        pending.replace(pointer)
        status.update(state="ready", message="", before=before, after=after)
    except TrainingCanceled:
        status.update(state="canceled", message="", progress=0)
        if temporary.exists():
            shutil.rmtree(temporary)
    except Exception as error:
        status.update(state="error", message=f"{type(error).__name__}: {error}", progress=0)
        if temporary.exists():
            shutil.rmtree(temporary)


def word_error(expected, actual):
    a = re.findall(r"\w+", expected.casefold())
    b = re.findall(r"\w+", actual.casefold())
    if not a:
        raise ValueError("Transcript must contain words")
    previous = list(range(len(b) + 1))
    for i, word in enumerate(a, 1):
        current = [i]
        for j, candidate in enumerate(b, 1):
            current.append(min(current[-1] + 1, previous[j] + 1, previous[j - 1] + (word != candidate)))
        previous = current
    return previous[-1] / len(a)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, _format, *_args):
        pass

    def allowed(self):
        return self.headers.get("Origin") == ORIGIN and self.headers.get("Host") in ("127.0.0.1:18128", "localhost:18128")

    def reply(self, code, payload):
        self.send_response(code)
        self.send_header("Access-Control-Allow-Origin", ORIGIN)
        self.send_header("Vary", "Origin")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(payload).encode())

    def do_OPTIONS(self):
        if not self.allowed():
            return self.reply(403, {"error": "Origin not allowed"})
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", ORIGIN)
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Vary", "Origin")
        self.end_headers()

    def do_GET(self):
        if not self.allowed():
            return self.reply(403, {"error": "Origin not allowed"})
        if self.path != "/status":
            return self.reply(404, {"error": "Not found"})
        try:
            return self.reply(200, {
                "samples": {lang: len(samples(lang)) for lang in ("uk", "en")},
                "models": {lang: model_path(lang) is not None for lang in ("uk", "en")},
                "training": dict(status),
            })
        except (OSError, ValueError):
            return self.reply(500, {"error": "Could not read the voice profile"})

    def do_POST(self):
        if not self.allowed():
            return self.reply(403, {"error": "Origin not allowed"})
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {"error": "Expected JSON"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= MAX_BODY:
                raise ValueError("Invalid request size")
            body = json.loads(self.rfile.read(size))
            lang = language(body.get("language"))
            if self.path == "/sample":
                with lock:
                    if status["state"] == "training":
                        return self.reply(409, {"error": "Training is in progress"})
                    save_sample(lang, body.get("text"), body.get("audio"))
                return self.reply(201, {"count": len(samples(lang))})
            if self.path == "/train":
                with lock:
                    if status["state"] == "training":
                        return self.reply(409, {"error": "Training is in progress"})
                    if len(samples(lang)) < MIN_SAMPLES:
                        raise ValueError(f"At least {MIN_SAMPLES} recordings are required")
                    status.clear()
                    status.update(state="training", message="", progress=0, language=lang)
                    cancel_training.clear()
                    threading.Thread(target=train, args=(lang,), daemon=True).start()
                return self.reply(202, {"state": "training"})
            if self.path == "/cancel":
                with lock:
                    if status["state"] != "training":
                        return self.reply(409, {"error": "No training in progress"})
                    cancel_training.set()
                return self.reply(202, {"state": "canceling"})
            if self.path == "/transcribe":
                with lock:
                    if status["state"] == "training":
                        return self.reply(409, {"error": "Training is in progress"})
                    text = transcribe(lang, body.get("audio"))
                if not text:
                    return self.reply(422, {"error": "No speech recognized"})
                return self.reply(200, {"text": text})
            if self.path == "/delete":
                with lock:
                    if status["state"] == "training":
                        return self.reply(409, {"error": "Training is in progress"})
                    directory = DATA / lang
                    if directory.exists():
                        shutil.rmtree(directory)
                return self.reply(200, {"deleted": True})
            return self.reply(404, {"error": "Not found"})
        except (ValueError, TypeError, json.JSONDecodeError, wave.Error) as error:
            return self.reply(400, {"error": str(error)})
        except OSError:
            return self.reply(500, {"error": "Could not store recording"})
        except Exception as error:
            print(f"Voice service failed: {type(error).__name__}", flush=True)
            return self.reply(500, {"error": "Voice service failed"})


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 18128), Handler).serve_forever()
