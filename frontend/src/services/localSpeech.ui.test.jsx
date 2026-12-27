import { afterEach, expect, it, vi } from "vitest";
import { createLocalSpeech, localSpeechSupported } from "./localSpeech.js";
import * as voiceTraining from "./voiceTraining.js";

afterEach(() => {
  delete navigator.mediaDevices;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function installFakes() {
  let worker;
  let recorder;
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] };
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  const NativeBlob = window.Blob;
  vi.stubGlobal("Blob", class extends NativeBlob { async arrayBuffer() { return new ArrayBuffer(16); } });
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia }, configurable: true });
  vi.stubGlobal("Worker", class {
    constructor() { worker = this; }
    postMessage = vi.fn();
    terminate = vi.fn();
  });
  vi.stubGlobal("MediaRecorder", class {
    constructor() { recorder = this; this.state = "inactive"; this.mimeType = "audio/webm"; }
    start() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["audio"]) });
      this.onstop?.();
    }
  });
  vi.stubGlobal("AudioContext", class {
    state = "running";
    decodeAudioData = vi.fn().mockResolvedValue({ duration: 0.1 });
    close = vi.fn().mockResolvedValue();
  });
  vi.stubGlobal("OfflineAudioContext", class {
    destination = {};
    createBufferSource() { return { connect() {}, start() {} }; }
    startRendering = vi.fn().mockResolvedValue({ getChannelData: () => new Float32Array([0.1, 0.2]) });
  });
  return { get worker() { return worker; }, get recorder() { return recorder; }, getUserMedia, track };
}

it("records immediately while the model loads, then waits for it to transcribe", async () => {
  const fakes = installFakes();
  const statuses = [];
  const result = vi.fn();
  const error = vi.fn();
  const session = createLocalSpeech({ language: "uk", onStatus: (value) => statuses.push(value), onResult: result, onError: error });
  expect(localSpeechSupported()).toBe(true);
  expect(fakes.getUserMedia).not.toHaveBeenCalled();
  session.start();
  expect(statuses).toEqual(["starting"]);
  expect(fakes.getUserMedia).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(fakes.recorder?.state).toBe("recording"));
  session.finish();
  await vi.waitFor(() => expect(fakes.track.stop).toHaveBeenCalledOnce());
  expect(fakes.worker.postMessage).toHaveBeenCalledTimes(1);
  fakes.worker.onmessage({ data: { type: "ready" } });
  await vi.waitFor(() => expect(fakes.worker.postMessage).toHaveBeenCalledTimes(2));
  expect(fakes.worker.postMessage.mock.calls[1][0]).toMatchObject({ type: "transcribe", language: "uk" });
  fakes.worker.onmessage({ data: { type: "result", text: " Привіт " } });
  expect(result).toHaveBeenCalledWith("Привіт");
  expect(error).not.toHaveBeenCalled();
  expect([...new Set(statuses)]).toEqual(["starting", "recording", "transcribing"]);
  expect(fakes.track.stop).toHaveBeenCalled();
  expect(fakes.worker.terminate).toHaveBeenCalledOnce();
});

it("cancels a recording while the model loads and releases the microphone", async () => {
  const fakes = installFakes();
  const session = createLocalSpeech({ language: "uk", onStatus: vi.fn(), onResult: vi.fn(), onError: vi.fn() });
  session.start();
  await vi.waitFor(() => expect(fakes.recorder?.state).toBe("recording"));
  session.cancel();
  expect(fakes.worker.terminate).toHaveBeenCalledOnce();
  expect(fakes.track.stop).toHaveBeenCalledOnce();
});

it("stops a microphone stream that arrives after cancellation", async () => {
  const fakes = installFakes();
  let resolveStream;
  fakes.getUserMedia.mockReturnValue(new Promise((resolve) => { resolveStream = resolve; }));
  const session = createLocalSpeech({ language: "uk", onStatus: vi.fn(), onResult: vi.fn(), onError: vi.fn() });
  session.start();
  session.cancel();
  resolveStream({ getTracks: () => [fakes.track] });
  await vi.waitFor(() => expect(fakes.track.stop).toHaveBeenCalledOnce());
  expect(fakes.recorder).toBeUndefined();
});

it("surfaces model and microphone failures", async () => {
  const fakes = installFakes();
  const error = vi.fn();
  const session = createLocalSpeech({ language: "uk", onStatus: vi.fn(), onResult: vi.fn(), onError: error });
  session.start();
  fakes.worker.onmessage({ data: { type: "error", stage: "load" } });
  expect(error).toHaveBeenCalledWith("localSpeechLoadError");
  const second = createLocalSpeech({ language: "uk", onStatus: vi.fn(), onResult: vi.fn(), onError: error });
  fakes.getUserMedia.mockRejectedValue({ name: "NotAllowedError" });
  second.start();
  await vi.waitFor(() => expect(error).toHaveBeenCalledWith("recognitionPermission"));
});

it("uses the trained local model without starting the browser Whisper worker", async () => {
  const fakes = installFakes();
  const request = vi.spyOn(voiceTraining, "voiceRequest").mockResolvedValue({ text: "Personal result" });
  const result = vi.fn();
  const session = createLocalSpeech({ language: "uk", personal: true, onStatus: vi.fn(), onResult: result, onError: vi.fn() });
  session.start();
  await vi.waitFor(() => expect(fakes.recorder?.state).toBe("recording"));
  expect(fakes.worker).toBeUndefined();
  session.finish();
  await vi.waitFor(() => expect(result).toHaveBeenCalledWith("Personal result"));
  expect(request).toHaveBeenCalledWith("/transcribe", expect.objectContaining({ language: "uk", audio: expect.any(String) }), expect.any(AbortSignal));
  request.mockRestore();
});

it("reports an unavailable trained model instead of silently falling back", async () => {
  const fakes = installFakes();
  const request = vi.spyOn(voiceTraining, "voiceRequest").mockRejectedValue(new Error("offline"));
  const error = vi.fn();
  const session = createLocalSpeech({ language: "en", personal: true, onStatus: vi.fn(), onResult: vi.fn(), onError: error });
  session.start();
  await vi.waitFor(() => expect(fakes.recorder?.state).toBe("recording"));
  session.finish();
  await vi.waitFor(() => expect(error).toHaveBeenCalledWith("personalSpeechError"));
  expect(fakes.worker).toBeUndefined();
  request.mockRestore();
});
