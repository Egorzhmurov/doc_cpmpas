import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import VoiceTraining from "./VoiceTraining.jsx";
import { messages } from "../lenguages/index.js";
import { decodeVoiceRecording, encodeVoiceWav, voiceRequest } from "../services/voiceTraining.js";

vi.mock("../services/voiceTraining.js", () => ({
  voiceRequest: vi.fn(),
  decodeVoiceRecording: vi.fn(),
  encodeVoiceWav: vi.fn(),
}));

afterEach(() => {
  cleanup();
  delete navigator.mediaDevices;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("saves a recording only after the user supplies its transcript", async () => {
  const stopTrack = vi.fn();
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true, value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }) },
  });
  vi.stubGlobal("MediaRecorder", class {
    constructor() { this.state = "inactive"; this.mimeType = "audio/webm"; }
    start() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      this.ondataavailable({ data: new Blob(["sample"]) });
      this.onstop();
    }
  });
  const current = { samples: { en: 0, uk: 0 }, models: { en: false, uk: false }, training: { state: "idle" } };
  voiceRequest.mockImplementation(async (path) => path === "/status" ? current : { count: 1 });
  decodeVoiceRecording.mockResolvedValue(new Float32Array(16000).fill(0.1));
  encodeVoiceWav.mockReturnValue("synthetic-wav");
  const recordingChanged = vi.fn();
  const { container } = render(<VoiceTraining t={messages.en} language="en" personal={false} onPersonalChange={vi.fn()} onRecordingChange={recordingChanged} />);
  const details = container.querySelector("details");
  details.open = true;
  fireEvent(details, new Event("toggle", { bubbles: true }));
  await screen.findByText("Saved recordings: 0 / 6");
  fireEvent.click(screen.getByRole("button", { name: "Record a phrase" }));
  await screen.findByRole("button", { name: "Stop recording" });
  fireEvent.click(screen.getByRole("button", { name: "Stop recording" }));
  await waitFor(() => expect(stopTrack).toHaveBeenCalled());
  expect(voiceRequest).not.toHaveBeenCalledWith("/sample", expect.anything());
  fireEvent.change(screen.getByLabelText("Exact transcript"), { target: { value: "Hello world" } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Save recording" }).disabled).toBe(false));
  fireEvent.click(screen.getByRole("button", { name: "Save recording" }));
  await waitFor(() => expect(voiceRequest).toHaveBeenCalledWith("/sample", {
    language: "en", text: "Hello world", audio: "synthetic-wav",
  }));
  expect(recordingChanged).toHaveBeenCalledWith(true);
  expect(recordingChanged).toHaveBeenCalledWith(false);
});

it("releases the microphone and discards a pending recording when closed", async () => {
  let resolveStream;
  const stopTrack = vi.fn();
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true, value: { getUserMedia: vi.fn(() => new Promise((resolve) => { resolveStream = resolve; })) },
  });
  voiceRequest.mockResolvedValue({ samples: { en: 0, uk: 0 }, models: { en: false, uk: false }, training: { state: "idle" } });
  const { container } = render(<VoiceTraining t={messages.en} language="en" personal={false} onPersonalChange={vi.fn()} onRecordingChange={vi.fn()} />);
  const details = container.querySelector("details");
  details.open = true;
  fireEvent(details, new Event("toggle", { bubbles: true }));
  await screen.findByText("Saved recordings: 0 / 6");
  fireEvent.click(screen.getByRole("button", { name: "Record a phrase" }));
  details.open = false;
  fireEvent(details, new Event("toggle", { bubbles: true }));
  await act(async () => resolveStream({ getTracks: () => [{ stop: stopTrack }] }));
  expect(stopTrack).toHaveBeenCalledOnce();
  expect(voiceRequest).not.toHaveBeenCalledWith("/sample", expect.anything());
});
