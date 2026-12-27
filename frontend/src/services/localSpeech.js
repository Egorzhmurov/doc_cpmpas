import { decodeVoiceRecording, encodeVoiceWav, voiceRequest } from "./voiceTraining.js";

const MAX_RECORDING_MS = 30000;
const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

export function localSpeechSupported() {
  return Boolean(window.Worker && window.MediaRecorder && navigator.mediaDevices?.getUserMedia &&
    window.AudioContext && window.OfflineAudioContext);
}

export function createLocalSpeech({ language, personal = false, onStatus, onResult, onError }) {
  let worker;
  let stream;
  let recorder;
  let timer;
  let canceled = false;
  let chunks = [];
  let chunkBytes = 0;
  let phase = "";
  let modelReady = false;
  let pendingSamples = null;
  const controller = new AbortController();

  function updateStatus(next) {
    if (phase === next) return;
    phase = next;
    onStatus(next);
  }

  function release() {
    clearTimeout(timer);
    if (recorder && recorder.state !== "inactive") recorder.stop();
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    worker?.terminate();
    worker = null;
    pendingSamples = null;
    controller.abort();
    chunks = [];
    chunkBytes = 0;
  }

  function cancel() {
    canceled = true;
    release();
  }

  function fail(code) {
    if (canceled) return;
    cancel();
    onError(code);
  }

  async function transcribe() {
    if (canceled) return;
    clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    const blob = new Blob(chunks, { type: recorder.mimeType });
    chunks = [];
    chunkBytes = 0;
    if (!blob.size || blob.size > MAX_AUDIO_BYTES) return fail("localSpeechAudioError");
    updateStatus("transcribing");
    try {
      const samples = await decodeVoiceRecording(blob);
      if (canceled) return;
      const energy = samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length;
      if (!Number.isFinite(energy) || energy < 0.000001) return fail("recognitionNoSpeech");
      if (personal) {
        let result;
        try {
          result = await voiceRequest("/transcribe", { language, audio: encodeVoiceWav(samples) }, controller.signal);
        } catch {
          return fail("personalSpeechError");
        }
        if (canceled) return;
        const text = typeof result.text === "string" ? result.text.trim() : "";
        if (!text) return fail("recognitionNoSpeech");
        if (text.length > 2000) return fail("localSpeechTooLong");
        cancel();
        onResult(text);
      } else if (modelReady) worker.postMessage({ type: "transcribe", samples, language }, [samples.buffer]);
      else pendingSamples = samples;
    } catch {
      fail("localSpeechAudioError");
    }
  }

  async function beginRecording() {
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (canceled) {
        nextStream.getTracks().forEach((track) => track.stop());
        return;
      }
      stream = nextStream;
      recorder = new window.MediaRecorder(stream);
      recorder.ondataavailable = (event) => {
        if (canceled || !event.data.size) return;
        chunkBytes += event.data.size;
        if (chunkBytes > MAX_AUDIO_BYTES) return fail("localSpeechAudioError");
        chunks.push(event.data);
      };
      recorder.onerror = () => fail("localSpeechAudioError");
      recorder.onstop = transcribe;
      recorder.start(1000);
      updateStatus("recording");
      timer = setTimeout(finish, MAX_RECORDING_MS);
    } catch (error) {
      fail(error?.name === "NotAllowedError" ? "recognitionPermission" : "recognitionMicrophone");
    }
  }

  function start() {
    updateStatus("starting");
    try {
      if (personal) {
        beginRecording();
        return;
      }
      worker = new Worker(new URL("./localSpeech.worker.js", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }) => {
        if (canceled) return;
        if (data.type === "ready") {
          modelReady = true;
          if (pendingSamples) {
            const samples = pendingSamples;
            pendingSamples = null;
            worker.postMessage({ type: "transcribe", samples, language }, [samples.buffer]);
          }
        }
        else if (data.type === "error") fail(data.stage === "load" ? "localSpeechLoadError" : "localSpeechTranscribeError");
        else if (data.type === "result") {
          const text = typeof data.text === "string" ? data.text.trim() : "";
          if (!text) return fail("recognitionNoSpeech");
          if (text.length > 2000) return fail("localSpeechTooLong");
          cancel();
          onResult(text);
        }
      };
      worker.onerror = () => fail(modelReady ? "localSpeechTranscribeError" : "localSpeechLoadError");
      worker.postMessage({ type: "load" });
      beginRecording();
    } catch {
      fail("localSpeechLoadError");
    }
  }

  function finish() {
    if (recorder?.state === "recording") {
      updateStatus("transcribing");
      recorder.stop();
    }
    else cancel();
  }

  return { start, finish, cancel };
}
