import base64
import http.client
import json
import sys
import tempfile
import threading
import unittest
import wave
from io import BytesIO
from pathlib import Path
from http.server import ThreadingHTTPServer

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import voice_training as voice


class VoiceTrainingTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.original_data = voice.DATA
        voice.DATA = Path(self.directory.name)
        voice.status.clear()
        voice.status.update(state="idle", message="", progress=0)
        voice.cancel_training.clear()
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), voice.Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        voice.DATA = self.original_data
        self.directory.cleanup()

    def request(self, method, path, body=None, origin=voice.ORIGIN):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port)
        payload = json.dumps(body).encode() if body is not None else None
        connection.request(method, path, payload, {
            "Host": "127.0.0.1:18128",
            "Origin": origin,
            "Content-Type": "application/json",
        })
        response = connection.getresponse()
        result = json.loads(response.read())
        connection.close()
        return response.status, result

    def test_recording_lifecycle_and_origin_restriction(self):
        output = BytesIO()
        with wave.open(output, "wb") as audio:
            audio.setnchannels(1)
            audio.setsampwidth(2)
            audio.setframerate(16000)
            audio.writeframes(b"\x01\x00" * 16000)
        sample = {"language": "uk", "text": "Перевірка", "audio": base64.b64encode(output.getvalue()).decode()}
        self.assertEqual(self.request("POST", "/sample", sample, "https://example.com")[0], 403)
        self.assertEqual(self.request("POST", "/sample", sample), (201, {"count": 1}))
        self.assertEqual(self.request("GET", "/status")[1]["samples"]["uk"], 1)
        self.assertEqual(self.request("POST", "/train", {"language": "uk"})[0], 400)
        self.assertEqual(self.request("POST", "/delete", {"language": "uk"}), (200, {"deleted": True}))
        self.assertEqual(self.request("GET", "/status")[1]["samples"]["uk"], 0)

    def test_rejects_bad_audio_and_language(self):
        self.assertEqual(self.request("POST", "/sample", {"language": "../", "text": "test", "audio": ""})[0], 400)
        self.assertEqual(self.request("POST", "/sample", {"language": "en", "text": "test", "audio": "!!!"})[0], 400)

    def test_word_error_counts_edits(self):
        self.assertEqual(voice.word_error("hello world", "hello world"), 0)
        self.assertEqual(voice.word_error("hello world", "hello"), 0.5)

    def test_training_cancellation_cannot_delete_data_while_running(self):
        voice.status.update(state="training", language="en")
        self.assertEqual(self.request("POST", "/delete", {"language": "en"})[0], 409)
        self.assertEqual(self.request("POST", "/cancel", {"language": "en"}), (202, {"state": "canceling"}))
        self.assertTrue(voice.cancel_training.is_set())


if __name__ == "__main__":
    unittest.main()
