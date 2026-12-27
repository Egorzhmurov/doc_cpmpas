import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Analyzer from "./Analyzer.jsx";
import { analyzeUrl, askTopic, searchVideos, synthesizeOstap } from "./services/api.js";
import { loadProgress, saveProgress } from "./services/progress.js";
import { createLocalSpeech, localSpeechSupported } from "./services/localSpeech.js";
import { createLocalTts, localTtsSupported } from "./services/localTts.js";

vi.mock("./components/Header.jsx", () => ({ default: () => null }));
vi.mock("./components/Sidebar.jsx", () => ({ default: () => null }));
vi.mock("./components/KnowledgeMap.jsx", () => ({ default: ({ result }) => <p>{result ? "Analyzed map" : "Example map"}</p> }));
vi.mock("./services/api.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, analyzeUrl: vi.fn().mockRejectedValue(Object.assign(new Error("unavailable"), { code: "llmNotConfigured" })), askTopic: vi.fn(), searchVideos: vi.fn(), synthesizeOstap: vi.fn() };
});
vi.mock("./services/progress.js", () => ({
  loadProgress: vi.fn().mockResolvedValue({ completed: [], favorites: [], analytics: { documents: 1, total: 1, completed: 0 } }),
  saveProgress: vi.fn(),
}));
vi.mock("./services/localSpeech.js", () => ({ createLocalSpeech: vi.fn(), localSpeechSupported: vi.fn() }));
vi.mock("./services/localTts.js", () => ({ createLocalTts: vi.fn(), localTtsSupported: vi.fn() }));

beforeEach(() => {
  analyzeUrl.mockReset().mockRejectedValue(Object.assign(new Error("unavailable"), { code: "llmNotConfigured" }));
  askTopic.mockReset();
  searchVideos.mockReset().mockResolvedValue([]);
  synthesizeOstap.mockReset();
  createLocalSpeech.mockReset();
  localSpeechSupported.mockReset().mockReturnValue(false);
  createLocalTts.mockReset();
  localTtsSupported.mockReset().mockReturnValue(true);
  loadProgress.mockReset().mockResolvedValue({ completed: [], favorites: [], analytics: { documents: 1, total: 1, completed: 0 } });
  saveProgress.mockReset();
});
afterEach(() => { cleanup(); localStorage.clear(); delete window.YT; vi.unstubAllGlobals(); vi.useRealTimers(); });

it("prefills a passed documentation URL and explains missing configuration without showing a result", async () => {
  localStorage.setItem("doccompass.language", "uk");
  render(<MemoryRouter initialEntries={[{ pathname: "/analyzer", state: { documentationUrl: "https://react.dev/learn" } }]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  expect(screen.getByLabelText("Посилання на документацію").value).toBe("https://react.dev/learn");
  fireEvent.click(screen.getByRole("button", { name: "Дослідити" }));
  expect((await screen.findByRole("alert")).textContent).toContain("LLM_API_KEY");
  expect(screen.getByText("Example map")).toBeTruthy();
  expect(screen.queryByText("Analyzed map")).toBeNull();
});

it("shows the returned map after a successful analysis", async () => {
  localStorage.setItem("doccompass.language", "en");
  analyzeUrl.mockResolvedValueOnce({ documentId: "doc1", title: "React docs", nodes: [{ id: "intro", label: "Introduction", summary: "React basics", anchor: "intro" }], edges: [] });
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Documentation URL"), { target: { value: "https://react.dev/learn" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  expect(await screen.findByText("Analyzed map")).toBeTruthy();
  expect(analyzeUrl).toHaveBeenCalledWith("https://react.dev/learn", "en");
});

it("searches for Ukrainian videos by default in the Ukrainian interface", async () => {
  localStorage.setItem("doccompass.language", "uk");
  analyzeUrl.mockResolvedValueOnce({
    documentId: "doc1", title: "Docs", nodes: [{ id: "intro", label: "Вступ", summary: "Опис", search_query_uk: "C++ & SQLite", anchor: null }], edges: [],
  });
  searchVideos.mockRejectedValueOnce(Object.assign(new Error("unavailable"), { code: "serverError" }));
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Посилання на документацію"), { target: { value: "https://example.com/docs" } });
  fireEvent.click(screen.getByRole("button", { name: "Дослідити" }));
  const link = await screen.findByRole("link", { name: /Знайти цю тему на YouTube/ });
  expect(new URL(link.href).searchParams.get("search_query")).toBe("C++ & SQLite українською");
  expect(searchVideos).toHaveBeenCalledWith({ documentId: "doc1", topicId: "intro", language: "uk" });
});

it("automatically analyzes a URL submitted from the homepage", async () => {
  localStorage.setItem("doccompass.language", "en");
  analyzeUrl.mockResolvedValueOnce({ documentId: "doc1", title: "React docs", nodes: [{ id: "intro", label: "Introduction", summary: "React basics", anchor: null }], edges: [] });
  render(<MemoryRouter initialEntries={[{ pathname: "/analyzer", state: { documentationUrl: "https://react.dev/learn", autoAnalyze: true } }]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  expect(await screen.findByText("Analyzed map")).toBeTruthy();
  expect(analyzeUrl).toHaveBeenCalledTimes(1);
  expect(analyzeUrl).toHaveBeenCalledWith("https://react.dev/learn", "en");
});

it("offers video configuration errors and sends a dictated question tied to the active document", async () => {
  localStorage.setItem("doccompass.language", "en");
  analyzeUrl.mockResolvedValueOnce({ documentId: "doc1", title: "Docs", nodes: [{ id: "intro", label: "Intro", summary: "Simple text", anchor: null }], edges: [] });
  searchVideos.mockRejectedValueOnce(Object.assign(new Error("missing"), { code: "videoNotConfigured" }));
  askTopic.mockResolvedValueOnce("Grounded answer");
  let callbacks;
  localSpeechSupported.mockReturnValue(true);
  const session = { start: vi.fn(() => callbacks.onStatus("recording")), finish: vi.fn(() => callbacks.onStatus("transcribing")), cancel: vi.fn() };
  createLocalSpeech.mockImplementation((options) => { callbacks = options; return session; });
    render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
    fireEvent.change(screen.getByLabelText("Documentation URL"), { target: { value: "https://example.com/docs" } });
    fireEvent.click(screen.getByRole("button", { name: "Explore" }));
    await screen.findByText("Simple text");
    fireEvent.click(screen.getByRole("tab", { name: "Videos" }));
    expect((await screen.findByRole("alert")).textContent).toContain("YOUTUBE_API_KEY");
    const fallback = screen.getByRole("link", { name: /Search YouTube for this topic/ });
    const fallbackUrl = new URL(fallback.href);
    expect(fallbackUrl.origin).toBe("https://www.youtube.com");
    expect(fallbackUrl.searchParams.get("search_query")).toBe("Docs Intro tutorial");
    expect(fallback.getAttribute("rel")).toBe("noopener noreferrer");
    fireEvent.click(screen.getByRole("tab", { name: "AI assistant" }));
    fireEvent.click(screen.getByRole("button", { name: "Dictate a question" }));
    expect(session.start).toHaveBeenCalledOnce();
    expect(askTopic).not.toHaveBeenCalled();
    const recordingButton = screen.getByRole("button", { name: "Stop recording and send" });
    expect(recordingButton.getAttribute("aria-pressed")).toBe("true");
    expect(recordingButton.getAttribute("title")).toBe("Stop recording and send");
    expect(recordingButton.querySelector(".lucide-mic")).toBeTruthy();
    expect(recordingButton.querySelector(".lucide-mic-off")).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Recording for up to 30 seconds");
    fireEvent.click(screen.getByRole("button", { name: "Stop recording and send" }));
    expect(session.finish).toHaveBeenCalledOnce();
    expect(askTopic).not.toHaveBeenCalled();
    act(() => callbacks.onResult("Explain this"));
    expect(await screen.findByText("Grounded answer")).toBeTruthy();
    expect(askTopic).toHaveBeenCalledWith({ documentId: "doc1", topicId: "intro", question: "Explain this" });
});

async function openAssistantWithAnswer() {
  localStorage.setItem("doccompass.language", "en");
  analyzeUrl.mockResolvedValueOnce({ documentId: "doc1", title: "Docs", nodes: [{ id: "intro", label: "Intro", summary: "Simple text", anchor: null }], edges: [] });
  askTopic.mockResolvedValueOnce("Grounded answer");
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Documentation URL"), { target: { value: "https://example.com/docs" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  await screen.findByText("Simple text");
  fireEvent.click(screen.getByRole("tab", { name: "AI assistant" }));
  fireEvent.change(screen.getByLabelText("Question about the topic"), { target: { value: "Explain this" } });
  fireEvent.click(screen.getByRole("button", { name: "Send question" }));
  await screen.findByText("Grounded answer");
}

it("uses local playback by default and cancels it when changing voices", async () => {
  let callbacks;
  const session = { start: vi.fn(() => callbacks.onStatus("loading")), cancel: vi.fn() };
  createLocalTts.mockImplementation((options) => { callbacks = options; return session; });
  await openAssistantWithAnswer();
  expect(screen.getByLabelText("Voice").value).toBe("local");
  fireEvent.click(screen.getByRole("button", { name: /Read answer aloud/ }));
  expect(createLocalTts).toHaveBeenCalledWith(expect.objectContaining({ text: "Grounded answer", language: "en" }));
  expect(screen.getByText(/Loading and preparing the local voice/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "browser" } });
  expect(session.cancel).toHaveBeenCalledOnce();
  act(() => callbacks.onError("localTtsError"));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("reports local synthesis errors and permits retry", async () => {
  let callbacks;
  createLocalTts.mockImplementation((options) => {
    callbacks = options;
    return { start: vi.fn(), cancel: vi.fn() };
  });
  await openAssistantWithAnswer();
  fireEvent.click(screen.getByRole("button", { name: /Read answer aloud/ }));
  act(() => callbacks.onError("localTtsError"));
  expect(screen.getByRole("alert").textContent).toContain("Could not load or generate local speech");
  expect(screen.getByRole("button", { name: /Read answer aloud/ })).toBeTruthy();
});

it("appends speech to typed text and sends once, retaining it if the request fails", async () => {
  let callbacks;
  localSpeechSupported.mockReturnValue(true);
  const session = { start: vi.fn(() => callbacks.onStatus("recording")), finish: vi.fn(() => callbacks.onStatus("transcribing")), cancel: vi.fn() };
  createLocalSpeech.mockImplementation((options) => { callbacks = options; return session; });
  await openAssistantWithAnswer();
  askTopic.mockRejectedValueOnce(Object.assign(new Error("offline"), { code: "networkError" }));
  fireEvent.change(screen.getByLabelText("Question about the topic"), { target: { value: "Typed" } });
  fireEvent.click(screen.getByRole("button", { name: "Dictate a question" }));
  expect(session.start).toHaveBeenCalledOnce();
  expect(screen.getByText(/first use downloads a model/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Stop recording and send" }));
  expect(session.finish).toHaveBeenCalledOnce();
  act(() => callbacks.onResult("Local question"));
  expect(screen.getByLabelText("Question about the topic").value).toBe("Typed Local question");
  expect(askTopic).toHaveBeenCalledTimes(2);
  expect(askTopic).toHaveBeenLastCalledWith({ documentId: "doc1", topicId: "intro", question: "Typed Local question" });
  expect((await screen.findByRole("alert")).textContent).toContain("Could not reach");
});

it("cancels a local recording when the assistant closes", async () => {
  let callbacks;
  localSpeechSupported.mockReturnValue(true);
  const session = { start: vi.fn(() => callbacks.onStatus("recording")), finish: vi.fn(), cancel: vi.fn() };
  createLocalSpeech.mockImplementation((options) => { callbacks = options; return session; });
  await openAssistantWithAnswer();
  fireEvent.click(screen.getByRole("button", { name: "Dictate a question" }));
  fireEvent.click(screen.getByRole("button", { name: "Close question panel" }));
  expect(session.cancel).toHaveBeenCalledOnce();
  act(() => callbacks.onResult("stale question"));
  expect(screen.queryByDisplayValue("stale question")).toBeNull();
  expect(askTopic).toHaveBeenCalledTimes(1);
});

it("does not automatically send after the recording time limit", async () => {
  let callbacks;
  localSpeechSupported.mockReturnValue(true);
  const session = { start: vi.fn(() => callbacks.onStatus("recording")), finish: vi.fn(), cancel: vi.fn() };
  createLocalSpeech.mockImplementation((options) => { callbacks = options; return session; });
  await openAssistantWithAnswer();
  fireEvent.change(screen.getByLabelText("Question about the topic"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Dictate a question" }));
  act(() => { callbacks.onStatus("transcribing"); callbacks.onResult("Recorded question"); });
  expect(screen.getByLabelText("Question about the topic").value).toBe("Recorded question");
  expect(screen.getByRole("alert").textContent).toContain("30-second limit");
  expect(askTopic).toHaveBeenCalledTimes(1);
});

it("shows microphone errors without sending or losing the typed draft", async () => {
  let callbacks;
  localSpeechSupported.mockReturnValue(true);
  const session = { start: vi.fn(() => callbacks.onStatus("starting")), finish: vi.fn(), cancel: vi.fn() };
  createLocalSpeech.mockImplementation((options) => { callbacks = options; return session; });
  await openAssistantWithAnswer();
  fireEvent.change(screen.getByLabelText("Question about the topic"), { target: { value: "Keep my text" } });
  fireEvent.click(screen.getByRole("button", { name: "Dictate a question" }));
  act(() => callbacks.onError("recognitionPermission"));
  expect(screen.getByRole("alert").textContent).toContain("denied access");
  expect(screen.getByLabelText("Question about the topic").value).toBe("Keep my text");
  expect(askTopic).toHaveBeenCalledTimes(1);
});

it("does not submit a later timed-out recording after a previous transcription fails", async () => {
  let callbacks;
  localSpeechSupported.mockReturnValue(true);
  const session = { start: vi.fn(() => callbacks.onStatus("recording")), finish: vi.fn(() => callbacks.onStatus("transcribing")), cancel: vi.fn() };
  createLocalSpeech.mockImplementation((options) => { callbacks = options; return session; });
  await openAssistantWithAnswer();
  fireEvent.change(screen.getByLabelText("Question about the topic"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Dictate a question" }));
  fireEvent.click(screen.getByRole("button", { name: "Stop recording and send" }));
  act(() => callbacks.onError("localSpeechTranscribeError"));
  fireEvent.click(screen.getByRole("button", { name: "Dictate a question" }));
  act(() => { callbacks.onStatus("transcribing"); callbacks.onResult("Retry"); });
  expect(screen.getByLabelText("Question about the topic").value).toBe("Retry");
  expect(screen.getByRole("alert").textContent).toContain("30-second limit");
  expect(askTopic).toHaveBeenCalledTimes(1);
});

it("loads voices asynchronously, selects the matching language, and ignores canceled speech events", async () => {
  let voiceList = [];
  let voicesChanged;
  const synth = {
    getVoices: () => voiceList,
    addEventListener: vi.fn((name, callback) => { if (name === "voiceschanged") voicesChanged = callback; }),
    removeEventListener: vi.fn(),
    speak: vi.fn(),
    cancel: vi.fn(),
    resume: vi.fn(),
  };
  vi.stubGlobal("speechSynthesis", synth);
  vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(text) { this.text = text; } });
  await openAssistantWithAnswer();
  fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "browser" } });
  expect(screen.getByText(/did not report any available voices/)).toBeTruthy();
  const voice = { lang: "en-GB" };
  voiceList = [{ lang: "uk-UA" }, voice];
  act(() => voicesChanged());
  expect(screen.queryByText(/did not report any available voices/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Read answer aloud/ }));
  const utterance = synth.speak.mock.calls[0][0];
  expect(utterance.voice).toBe(voice);
  expect(utterance.lang).toBe("en-US");
  act(() => utterance.onstart());
  fireEvent.click(screen.getByRole("button", { name: /Stop/ }));
  act(() => utterance.onerror());
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("button", { name: /Read answer aloud/ })).toBeTruthy();
});

it("reports stalled and failed speech instead of staying in playback mode", async () => {
  const synth = {
    getVoices: () => [{ lang: "en-US" }],
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    speak: vi.fn(),
    cancel: vi.fn(),
    resume: vi.fn(),
  };
  vi.stubGlobal("speechSynthesis", synth);
  vi.stubGlobal("SpeechSynthesisUtterance", class {});
  await openAssistantWithAnswer();
  fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "browser" } });
  vi.useFakeTimers();
  fireEvent.click(screen.getByRole("button", { name: /Read answer aloud/ }));
  act(() => vi.advanceTimersByTime(5000));
  expect(screen.getByRole("alert").textContent).toContain("Speech playback did not start");
  fireEvent.click(screen.getByRole("button", { name: /Read answer aloud/ }));
  const utterance = synth.speak.mock.calls[1][0];
  act(() => utterance.onerror());
  expect(screen.getByRole("alert").textContent).toContain("Could not read the answer aloud");
  expect(screen.getByRole("button", { name: /Read answer aloud/ })).toBeTruthy();
});

it("plays Ostap on request and releases the audio on completion", async () => {
  const audio = { play: vi.fn().mockResolvedValue(), pause: vi.fn() };
  vi.stubGlobal("Audio", class { constructor() { return audio; } });
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
  synthesizeOstap.mockResolvedValue(new Blob(["audio"], { type: "audio/mpeg" }));
  try {
    await openAssistantWithAnswer();
    fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "ostap" } });
    expect(screen.getByText(/sends the answer text to Microsoft/)).toBeTruthy();
    expect(synthesizeOstap).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Read answer aloud/ }));
    await waitFor(() => expect(audio.play).toHaveBeenCalledOnce());
    expect(synthesizeOstap.mock.calls[0][0]).toBe("Grounded answer");
    expect(audio.src).toBe("blob:test");
    act(() => audio.onended());
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
    expect(screen.getByRole("button", { name: /Read answer aloud/ })).toBeTruthy();
  } finally { delete URL.createObjectURL; delete URL.revokeObjectURL; }
});

it("cancels a pending Ostap request when changing voice and ignores a late response", async () => {
  let resolveAudio;
  const audio = { play: vi.fn(), pause: vi.fn() };
  vi.stubGlobal("Audio", class { constructor() { return audio; } });
  URL.createObjectURL = vi.fn();
  URL.revokeObjectURL = vi.fn();
  synthesizeOstap.mockReturnValue(new Promise((resolve) => { resolveAudio = resolve; }));
  try {
    await openAssistantWithAnswer();
    fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "ostap" } });
    fireEvent.click(screen.getByRole("button", { name: /Read answer aloud/ }));
    const signal = synthesizeOstap.mock.calls[0][1];
    fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "browser" } });
    expect(signal.aborted).toBe(true);
    await act(async () => resolveAudio(new Blob(["audio"])));
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(audio.play).not.toHaveBeenCalled();
  } finally { delete URL.createObjectURL; delete URL.revokeObjectURL; }
});

it("explains when the Microsoft voice is not configured", async () => {
  vi.stubGlobal("Audio", class { pause() {} });
  synthesizeOstap.mockRejectedValue(Object.assign(new Error("not configured"), { code: "ostapNotConfigured" }));
  await openAssistantWithAnswer();
  fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "ostap" } });
  fireEvent.click(screen.getByRole("button", { name: /Read answer aloud/ }));
  expect((await screen.findByRole("alert")).textContent).toContain("AZURE_SPEECH_KEY");
});

it("reports audio playback rejection", async () => {
  const audio = { pause: vi.fn(), play: vi.fn().mockRejectedValue(new Error("Playback blocked")) };
  vi.stubGlobal("Audio", class { constructor() { return audio; } });
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
  synthesizeOstap.mockResolvedValue(new Blob(["audio"]));
  try {
    await openAssistantWithAnswer();
    fireEvent.change(screen.getByLabelText("Voice"), { target: { value: "ostap" } });
    fireEvent.click(screen.getByRole("button", { name: /Read answer aloud/ }));
    expect((await screen.findByRole("alert")).textContent).toContain("Could not obtain or play Ostap");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
  } finally { delete URL.createObjectURL; delete URL.revokeObjectURL; }
});

it("discards a late answer when a new document is analyzed", async () => {
  localStorage.setItem("doccompass.language", "en");
  const graph = (documentId, label) => ({ documentId, title: label, nodes: [{ id: "intro", label, summary: label, anchor: null }], edges: [] });
  analyzeUrl.mockResolvedValueOnce(graph("old", "Old document")).mockResolvedValueOnce(graph("new", "New document"));
  let resolveAnswer;
  askTopic.mockReturnValueOnce(new Promise((resolve) => { resolveAnswer = resolve; }));
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  const url = screen.getByLabelText("Documentation URL");
  fireEvent.change(url, { target: { value: "https://example.com/old" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  await screen.findByText("Old document", { selector: "h2" });
  fireEvent.click(screen.getByRole("tab", { name: "AI assistant" }));
  fireEvent.change(screen.getByLabelText("Question about the topic"), { target: { value: "Why?" } });
  fireEvent.click(screen.getByRole("button", { name: "Send question" }));
  fireEvent.change(url, { target: { value: "https://example.com/new" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  await screen.findByText("New document", { selector: "h2" });
  resolveAnswer("Stale answer");
  await waitFor(() => expect(screen.queryByText("Stale answer")).toBeNull());
});

it("shows dated video results and clears them when the language changes", async () => {
  localStorage.setItem("doccompass.language", "en");
  analyzeUrl.mockResolvedValueOnce({ documentId: "doc1", title: "Docs", nodes: [{ id: "intro", label: "Intro", summary: "Summary", anchor: null }], edges: [] });
  searchVideos.mockResolvedValueOnce([{ id: "abcdefghijk", title: "Recent lesson", channel: "Teacher", publishedAt: "2025-01-01T00:00:00Z", url: "https://www.youtube.com/watch?v=abcdefghijk", languageStatus: "unknown" }]);
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Documentation URL"), { target: { value: "https://example.com/docs" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  await screen.findByText("Intro", { selector: "h2" });
  fireEvent.click(screen.getByRole("tab", { name: "Videos" }));
  expect((await screen.findByRole("link", { name: /open on youtube/i })).getAttribute("href")).toBe("https://www.youtube.com/watch?v=abcdefghijk");
  const preview = document.querySelector(".video-thumbnail img");
  expect(preview.getAttribute("src")).toBe("https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg");
  expect(preview.parentElement.getAttribute("aria-label")).toBe("Play in the app: Recent lesson");
  fireEvent.error(preview);
  expect(preview.hidden).toBe(true);
  expect(screen.getByRole("link", { name: /open on youtube/i })).toBeTruthy();
  expect(screen.getByText(/Language unknown/)).toBeTruthy();
  expect(searchVideos).toHaveBeenCalledWith({ documentId: "doc1", topicId: "intro", language: "en" });
  searchVideos.mockResolvedValueOnce([]);
  fireEvent.change(screen.getByLabelText("Video language"), { target: { value: "uk" } });
  expect(screen.queryByRole("button", { name: /recent lesson/i })).toBeNull();
  expect(await screen.findByText(/No suitable videos were found/)).toBeTruthy();
  expect(new URL(screen.getByRole("link", { name: /Search YouTube for this topic/ }).href).searchParams.get("search_query")).toBe("Docs Intro українською");
  expect(searchVideos).toHaveBeenLastCalledWith({ documentId: "doc1", topicId: "intro", language: "uk" });
});

it("explains YouTube rate limits and provides a direct search link", async () => {
  localStorage.setItem("doccompass.language", "en");
  analyzeUrl.mockResolvedValueOnce({ documentId: "doc1", title: "Docs", nodes: [{ id: "intro", label: "Intro", summary: "Summary", anchor: null }], edges: [] });
  searchVideos.mockRejectedValueOnce(Object.assign(new Error("limited"), { code: "videoRateLimited" }));
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Documentation URL"), { target: { value: "https://example.com/docs" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  expect((await screen.findByRole("alert")).textContent).toContain("YouTube is limiting");
  expect(screen.getByRole("link", { name: /Search YouTube for this topic/ })).toBeTruthy();
});

it("ignores a late video search result after selecting a different topic", async () => {
  localStorage.setItem("doccompass.language", "en");
  let resolveFirst;
  analyzeUrl.mockResolvedValueOnce({ documentId: "doc1", title: "Docs", nodes: [
    { id: "intro", label: "Intro", summary: "First", anchor: null },
    { id: "second", label: "Second", summary: "Second", anchor: null },
  ], edges: [] });
  searchVideos.mockImplementation(({ topicId }) => topicId === "intro"
    ? new Promise((resolve) => { resolveFirst = resolve; })
    : Promise.resolve([]));
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Documentation URL"), { target: { value: "https://example.com/docs" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  await waitFor(() => expect(resolveFirst).toBeTypeOf("function"));
  fireEvent.click(screen.getByRole("button", { name: "Open topic materials: Second" }));
  await screen.findByText(/No suitable videos were found/);
  await act(async () => resolveFirst([{ id: "abcdefghijk", title: "Old topic video", channel: "Teacher", publishedAt: "2025-01-01", url: "https://www.youtube.com/watch?v=abcdefghijk", languageStatus: "audio" }]));
  expect(screen.queryByText("Old topic video")).toBeNull();
  expect(screen.getByText("Second", { selector: "h2" })).toBeTruthy();
});

it("offers to reanalyze the same document when video context expires", async () => {
  localStorage.setItem("doccompass.language", "en");
  const graph = (id) => ({ documentId: id, title: "Docs", nodes: [{ id: "intro", label: "Intro", summary: "Summary", anchor: null }], edges: [] });
  analyzeUrl.mockResolvedValueOnce(graph("old")).mockResolvedValueOnce(graph("new"));
  searchVideos.mockRejectedValueOnce(Object.assign(new Error("expired"), { code: "documentExpired" })).mockResolvedValueOnce([]);
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  const input = screen.getByLabelText("Documentation URL");
  fireEvent.change(input, { target: { value: "https://example.com/docs" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  await screen.findByText("Intro", { selector: "h2" });
  fireEvent.click(screen.getByRole("tab", { name: "Videos" }));
  expect((await screen.findByRole("alert")).textContent).toContain("expired");
  fireEvent.change(input, { target: { value: "https://example.com/other" } });
  fireEvent.click(screen.getByRole("button", { name: "Analyze again" }));
  await waitFor(() => expect(analyzeUrl).toHaveBeenLastCalledWith("https://example.com/docs", "en"));
  expect(await screen.findByText("Intro", { selector: "h2" })).toBeTruthy();
  await screen.findByText(/No suitable videos were found/);
  expect(searchVideos).toHaveBeenLastCalledWith({ documentId: "new", topicId: "intro", language: "en" });
});

it("restores and saves progress and displays SQL-backed analytics", async () => {
  localStorage.setItem("doccompass.language", "en");
  analyzeUrl.mockResolvedValueOnce({ documentId: "doc1", title: "Docs", nodes: [{ id: "intro", label: "Intro", summary: "Summary", anchor: "intro" }], edges: [] });
  loadProgress.mockResolvedValueOnce({ completed: ["intro"], favorites: [], analytics: { documents: 2, total: 3, completed: 2 } });
  saveProgress.mockResolvedValueOnce({ completed: [], favorites: [], analytics: { documents: 2, total: 3, completed: 1 } });
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Documentation URL"), { target: { value: "https://example.com/docs" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  const completed = await screen.findByRole("button", { name: "Document topic: Intro — Mark as not studied" });
  await waitFor(() => expect(completed.disabled).toBe(false));
  expect(screen.getByLabelText("Learning analytics").textContent).toContain("2/3");
  fireEvent.click(completed);
  await waitFor(() => expect(saveProgress).toHaveBeenCalledWith("doc1", "intro", "completed", false));
  expect(await screen.findByRole("button", { name: "Document topic: Intro — Mark as studied" })).toBeTruthy();
  expect(screen.getByLabelText("Learning analytics").textContent).toContain("1/3");
});

it("surfaces progress loading errors and retries without losing the document", async () => {
  localStorage.setItem("doccompass.language", "en");
  analyzeUrl.mockResolvedValueOnce({ documentId: "doc1", title: "Docs", nodes: [{ id: "intro", label: "Intro", summary: "Summary", anchor: null }], edges: [] });
  loadProgress.mockRejectedValueOnce(Object.assign(new Error("offline"), { code: "progressUnavailable" }));
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Documentation URL"), { target: { value: "https://example.com/docs" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load or save progress");
  expect(screen.getByRole("button", { name: "Document topic: Intro — Mark as studied" }).disabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(screen.getByRole("button", { name: "Document topic: Intro — Mark as studied" }).disabled).toBe(false));
});

it("shows reading and video materials for the selected topic and saves reading completion", async () => {
  localStorage.setItem("doccompass.language", "en");
  analyzeUrl.mockResolvedValueOnce({ documentId: "doc1", title: "Docs", nodes: [
    { id: "intro", label: "Intro", summary: "First summary", anchor: "intro" },
    { id: "second", label: "Second", summary: "Second summary", anchor: "second" },
  ], edges: [] });
  saveProgress.mockResolvedValueOnce({ completed: ["second"], favorites: [], analytics: { documents: 1, total: 2, completed: 1 } });
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Documentation URL"), { target: { value: "https://example.com/docs" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  await screen.findByText("Intro", { selector: "h2" });
  fireEvent.click(screen.getByRole("button", { name: "Open topic materials: Second" }));
  expect(screen.getByText("Second summary", { selector: ".reading-materials p" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Read the documentation section" }).getAttribute("href")).toBe("https://example.com/docs#second");
  expect(screen.getByText("What to watch")).toBeTruthy();
  await waitFor(() => expect(searchVideos).toHaveBeenLastCalledWith({ documentId: "doc1", topicId: "second", language: "en" }));
  await screen.findByText(/No suitable videos were found/);
  const searchCount = searchVideos.mock.calls.length;
  fireEvent.click(screen.getByRole("button", { name: "Open topic materials: Second" }));
  expect(screen.getByText(/No suitable videos were found/)).toBeTruthy();
  expect(searchVideos).toHaveBeenCalledTimes(searchCount);
  expect(saveProgress).not.toHaveBeenCalled();
  const studied = screen.getByRole("button", { name: "I studied this topic" });
  await waitFor(() => expect(studied.disabled).toBe(false));
  fireEvent.click(studied);
  await waitFor(() => expect(saveProgress).toHaveBeenCalledWith("doc1", "second", "completed", true));
  expect(await screen.findByRole("button", { name: "Document topic: Second — Mark as not studied" })).toBeTruthy();
});

it("keeps the completion circle available on videos and opens a topic-specific question drawer", async () => {
  localStorage.setItem("doccompass.language", "en");
  analyzeUrl.mockResolvedValueOnce({ documentId: "doc1", title: "Docs", nodes: [{ id: "intro", label: "Intro", summary: "Summary", anchor: null }], edges: [] });
  saveProgress.mockResolvedValueOnce({ completed: ["intro"], favorites: [], analytics: { documents: 1, total: 1, completed: 1 } });
  askTopic.mockResolvedValueOnce("Detailed answer");
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Documentation URL"), { target: { value: "https://example.com/docs" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  await screen.findByText("Intro", { selector: "h2" });
  fireEvent.click(screen.getByRole("tab", { name: "Videos" }));
  const circle = screen.getByRole("button", { name: "Document topic: Intro — Mark as studied" });
  await waitFor(() => expect(circle.disabled).toBe(false));
  fireEvent.click(circle);
  await waitFor(() => expect(saveProgress).toHaveBeenCalledWith("doc1", "intro", "completed", true));
  expect(screen.getByRole("button", { name: "Document topic: Intro — Mark as not studied" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "Ask the AI a question" }));
  expect(screen.getByRole("dialog", { name: "Ask the AI a question" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Completed ✓ — undo" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.change(screen.getByLabelText("Question about the topic"), { target: { value: "Explain this" } });
  fireEvent.click(screen.getByRole("button", { name: "Send question" }));
  expect(await screen.findByText("Detailed answer")).toBeTruthy();
  expect(askTopic).toHaveBeenCalledWith({ documentId: "doc1", topicId: "intro", question: "Explain this" });
  fireEvent.keyDown(document, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("marks only the active topic complete when its embedded video ends", async () => {
  localStorage.setItem("doccompass.language", "en");
  let events;
  const destroy = vi.fn();
  window.YT = { PlayerState: { ENDED: 0 }, Player: class {
    constructor(_element, options) { events = options.events; }
    destroy() { destroy(); }
  } };
  analyzeUrl.mockResolvedValueOnce({ documentId: "doc1", title: "Docs", nodes: [
    { id: "intro", label: "Intro", summary: "Summary", anchor: "intro" },
    { id: "second", label: "Second", summary: "Other", anchor: "second" },
  ], edges: [] });
  searchVideos.mockResolvedValue([{ id: "abcdefghijk", title: "React lesson", channel: "Teacher", publishedAt: "2025-01-01", url: "https://www.youtube.com/watch?v=abcdefghijk", languageStatus: "audio" }]);
  saveProgress.mockResolvedValueOnce({ completed: ["intro"], favorites: [], analytics: { documents: 1, total: 2, completed: 1 } });
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Documentation URL"), { target: { value: "https://example.com/docs" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  fireEvent.click(await screen.findByRole("button", { name: "Play in the app: React lesson" }));
  await waitFor(() => expect(events).toBeDefined());
  act(() => events.onStateChange({ data: 1 }));
  expect(saveProgress).not.toHaveBeenCalled();
  act(() => events.onStateChange({ data: 0 }));
  await waitFor(() => expect(saveProgress).toHaveBeenCalledWith("doc1", "intro", "completed", true));
  expect(await screen.findByRole("button", { name: "Document topic: Intro — Mark as not studied" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: /2\. Second/ }));
  expect(destroy).toHaveBeenCalled();
  act(() => events.onStateChange({ data: 0 }));
  expect(saveProgress).toHaveBeenCalledTimes(1);
});

it("retains a finished video completion for retry after a save failure", async () => {
  localStorage.setItem("doccompass.language", "en");
  let events;
  window.YT = { PlayerState: { ENDED: 0 }, Player: class {
    constructor(_element, options) { events = options.events; }
    destroy() {}
  } };
  analyzeUrl.mockResolvedValueOnce({ documentId: "doc1", title: "Docs", nodes: [{ id: "intro", label: "Intro", summary: "Summary", anchor: null }], edges: [] });
  searchVideos.mockResolvedValueOnce([{ id: "abcdefghijk", title: "Lesson", channel: "Teacher", publishedAt: "2025-01-01", url: "https://www.youtube.com/watch?v=abcdefghijk", languageStatus: "audio" }]);
  saveProgress.mockRejectedValueOnce(Object.assign(new Error("offline"), { code: "progressUnavailable" }))
    .mockResolvedValueOnce({ completed: ["intro"], favorites: [], analytics: { documents: 1, total: 1, completed: 1 } });
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Documentation URL"), { target: { value: "https://example.com/docs" } });
  fireEvent.click(screen.getByRole("button", { name: "Explore" }));
  fireEvent.click(await screen.findByRole("button", { name: "Play in the app: Lesson" }));
  await waitFor(() => expect(events).toBeDefined());
  act(() => events.onStateChange({ data: 0 }));
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load or save progress");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await waitFor(() => expect(saveProgress).toHaveBeenCalledTimes(2));
  expect(await screen.findByRole("button", { name: "Document topic: Intro — Mark as not studied" })).toBeTruthy();
});

it("offers clearly labeled article and video searches for a demo topic", () => {
  localStorage.setItem("doccompass.language", "en");
  render(<MemoryRouter initialEntries={["/analyzer"]}><Routes><Route path="/analyzer" element={<Analyzer />} /></Routes></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Open topic materials: Tools" }));
  const articles = new URL(screen.getByRole("link", { name: "Search for articles on this topic" }).href);
  const videos = new URL(screen.getByRole("link", { name: /Search YouTube for this topic/ }).href);
  expect(articles.searchParams.get("q")).toBe("Model Context Protocol Tools");
  expect(videos.searchParams.get("search_query")).toBe("Model Context Protocol Tools tutorial");
  expect(saveProgress).not.toHaveBeenCalled();
});
