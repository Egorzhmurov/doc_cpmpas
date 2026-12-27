import test from "node:test";
import assert from "node:assert/strict";
import { analyzeUrl, askTopic, isHttpUrl, searchVideos, synthesizeOstap } from "./api.js";

test("accepts HTTP URLs only", () => {
  assert.equal(isHttpUrl("https://example.com/docs"), true);
  assert.equal(isHttpUrl("file:///example"), false);
  assert.equal(isHttpUrl("not a URL"), false);
});

test("sends URL and returns a valid graph", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const graph = { title: "Docs", nodes: [{ id: "a", label: "A", summary: "Summary", anchor: null }], edges: [] };
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "/api/analyze-url");
    assert.deepEqual(JSON.parse(options.body), { url: "https://example.com" });
    return new Response(JSON.stringify(graph), { status: 200 });
  };
  assert.deepEqual(await analyzeUrl("https://example.com"), graph);
});

test("surfaces API errors and rejects graphs with broken connections", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({ error: "API failed" }), { status: 500 });
  await assert.rejects(analyzeUrl("https://example.com"), (error) => {
    assert.equal(error.code, "serverError");
    assert.equal(error.detail, "API failed");
    return true;
  });
  globalThis.fetch = async () => new Response(JSON.stringify({
    title: "Docs",
    nodes: [{ id: "a", label: "A", summary: "Summary", anchor: null }],
    edges: [{ source: "a", target: "missing" }],
  }), { status: 200 });
  await assert.rejects(analyzeUrl("https://example.com"), /invalid connections/);
});

test("maps the missing LLM configuration error without masking other 503 errors", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async () => new Response(JSON.stringify({ error: "LLM is not configured", code: "LLM_NOT_CONFIGURED" }), { status: 503 });
  await assert.rejects(analyzeUrl("https://example.com"), { code: "llmNotConfigured" });
  await assert.rejects(askTopic({ title: "Docs", topic: "A", summary: "", question: "Why?" }), { code: "llmNotConfigured" });
  globalThis.fetch = async () => new Response(JSON.stringify({ error: "Maintenance" }), { status: 503 });
  await assert.rejects(analyzeUrl("https://example.com"), { code: "serverError", detail: "Maintenance" });
});

test("sends a topic question and rejects empty answers", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const request = { title: "Docs", topic: "Routing", summary: "A summary", question: "Why?" };
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "/api/ask");
    assert.deepEqual(JSON.parse(options.body), request);
    return new Response(JSON.stringify({ answer: "An answer" }), { status: 200 });
  };
  assert.equal(await askTopic(request), "An answer");
  globalThis.fetch = async () => new Response(JSON.stringify({ answer: "" }), { status: 200 });
  await assert.rejects(askTopic(request), /пустой ответ/);
});

test("video results require an explicit language status", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  const video = { id: "abcdefghijk", title: "React intro", channel: "Teacher", publishedAt: "2025-01-01", url: "https://www.youtube.com/watch?v=abcdefghijk" };
  const request = { documentId: "doc", topicId: "intro", language: "en" };
  globalThis.fetch = async () => new Response(JSON.stringify({ videos: [{ ...video, languageStatus: "unknown" }] }), { status: 200 });
  assert.equal((await searchVideos(request))[0].languageStatus, "unknown");
  globalThis.fetch = async () => new Response(JSON.stringify({ videos: [video] }), { status: 200 });
  await assert.rejects(searchVideos(request), { code: "invalidResponse" });
  globalThis.fetch = async () => new Response(JSON.stringify({ code: "VIDEO_RATE_LIMITED" }), { status: 503 });
  await assert.rejects(searchVideos(request), { code: "videoRateLimited" });
});

test("sends text for Ostap and maps missing configuration and outdated backend", async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = originalFetch; });
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "/api/speech");
    assert.deepEqual(JSON.parse(options.body), { text: "Вітаю!" });
    return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/mpeg" } });
  };
  assert.equal((await synthesizeOstap("Вітаю!")).size, 3);
  globalThis.fetch = async () => new Response(JSON.stringify({ code: "SPEECH_NOT_CONFIGURED" }), { status: 503 });
  await assert.rejects(synthesizeOstap("Вітаю!"), { code: "ostapNotConfigured" });
  globalThis.fetch = async () => new Response("Not found", { status: 404 });
  await assert.rejects(synthesizeOstap("Вітаю!"), { code: "ostapBackendOutdated" });
});
