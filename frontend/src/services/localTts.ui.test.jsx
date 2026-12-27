import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createLocalTts, splitSpeechText } from "./localTts.js";
import { phonemeIds } from "./localTtsPhonemes.js";

let worker;
let audio;
let callbacks;

beforeEach(() => {
  worker = { postMessage: vi.fn(), terminate: vi.fn() };
  audio = { play: vi.fn().mockResolvedValue(), pause: vi.fn() };
  vi.stubGlobal("Worker", class { constructor() { return worker; } });
  vi.stubGlobal("Audio", class { constructor() { return audio; } });
  URL.createObjectURL = vi.fn(() => "blob:speech");
  URL.revokeObjectURL = vi.fn();
  callbacks = { onStatus: vi.fn(), onEnd: vi.fn(), onError: vi.fn() };
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete URL.createObjectURL;
  delete URL.revokeObjectURL;
});

it("splits long speech without dropping words or breaking surrogate pairs", () => {
  const text = `${"word ".repeat(70)}${"😀".repeat(130)} end`;
  const chunks = splitSpeechText(text);
  expect(chunks.length).toBeGreaterThan(1);
  expect(chunks.every((chunk) => chunk.length <= 250)).toBe(true);
  expect(chunks.join("").replace(/\s/g, "")).toBe(text.replace(/\s/g, ""));
  expect(chunks.every((chunk) => !/[\uD800-\uDBFF]$|^[\uDC00-\uDFFF]/.test(chunk))).toBe(true);
});

it("maps phonemes using the selected voice and skips unsupported symbols", () => {
  const map = { "^": [1], "_": [0], "$": [2], t: [32], r: [30] };
  expect(phonemeIds(["t", "̪", "r"], map)).toEqual([1, 0, 32, 0, 30, 0, 2]);
  expect(() => phonemeIds(["̪"], map)).toThrow("No supported phonemes");
});

it("plays each chunk in order and releases resources on completion", async () => {
  const text = "word ".repeat(80);
  const session = createLocalTts({ text, language: "uk", ...callbacks });
  session.start();
  expect(worker.postMessage).toHaveBeenCalledWith({ type: "load", language: "uk" });
  await worker.onmessage({ data: { type: "ready" } });
  expect(worker.postMessage.mock.calls[1][0].text).toBe(splitSpeechText(text)[0]);
  await worker.onmessage({ data: { type: "audio", audio: new Blob(["audio"]) } });
  expect(audio.play).toHaveBeenCalledOnce();
  audio.onended();
  expect(worker.postMessage.mock.calls[2][0].text).toBe(splitSpeechText(text)[1]);
  await worker.onmessage({ data: { type: "audio", audio: new Blob(["audio"]) } });
  audio.onended();
  expect(callbacks.onEnd).toHaveBeenCalledOnce();
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
});

it("ignores late worker events after cancellation", async () => {
  const session = createLocalTts({ text: "Hello", language: "en", ...callbacks });
  session.start();
  session.cancel();
  await worker.onmessage({ data: { type: "audio", audio: new Blob(["audio"]) } });
  expect(audio.play).not.toHaveBeenCalled();
  expect(callbacks.onError).not.toHaveBeenCalled();
  expect(worker.terminate).toHaveBeenCalledOnce();
});

it("stops active playback and revokes its object URL on cancellation", async () => {
  const session = createLocalTts({ text: "Hello", language: "en", ...callbacks });
  session.start();
  await worker.onmessage({ data: { type: "audio", audio: new Blob(["audio"]) } });
  session.cancel();
  expect(audio.pause).toHaveBeenCalledOnce();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:speech");
  expect(worker.terminate).toHaveBeenCalledOnce();
});

it("reports a rejected audio playback and releases the worker", async () => {
  audio.play.mockRejectedValue(new Error("blocked"));
  const session = createLocalTts({ text: "Hello", language: "en", ...callbacks });
  session.start();
  await worker.onmessage({ data: { type: "audio", audio: new Blob(["audio"]) } });
  expect(callbacks.onError).toHaveBeenCalledWith("localTtsPlaybackError");
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:speech");
});
