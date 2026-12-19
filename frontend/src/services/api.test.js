import test from "node:test";
import assert from "node:assert/strict";
import { analyzeUrl, askTopic, isHttpUrl } from "./api.js";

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
