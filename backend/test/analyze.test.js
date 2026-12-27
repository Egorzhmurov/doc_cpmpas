import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

test("analysis fetches the document, sends its contents to the model, and returns validated anchors", async (t) => {
  let prompt;
  let modelMode = "ok";
  const mock = createServer(async (req, res) => {
    if (req.url === "/docs") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<title>Test docs</title><main><h1 id='intro'>Introduction</h1><p>Documentation content.</p></main>");
      return;
    }
    if (req.url === "/empty" || req.url === "/js") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end(req.url === "/empty" ? "<main></main>" : "<main>Please enable JavaScript to run this app.</main>");
      return;
    }
    if (req.url !== "/v1/chat/completions") { res.writeHead(404); res.end(); return; }
    if (modelMode === "reject" || modelMode === "auth") {
      res.writeHead(modelMode === "auth" ? 401 : 400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Mock provider rejected the request: test-key", type: "invalid_request_error" } }));
      return;
    }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    prompt = JSON.parse(Buffer.concat(chunks).toString());
    res.writeHead(200, { "content-type": "application/json" });
    if (!prompt.response_format) {
      res.end(JSON.stringify({ choices: [{ message: { content: "Grounded answer" }, finish_reason: "stop" }] }));
      return;
    }
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
      title: "Test docs", nodes: [
        { id: "intro", label: "Introduction", summary: "Documentation content.", anchor: "intro" },
        { id: modelMode === "duplicate" ? "intro" : "other", label: "Other", summary: "Other topic.", anchor: "invented" },
      ], edges: [{ source: "intro", target: "other" }],
    }) }, finish_reason: "stop" }] }));
  });
  mock.listen(0, "127.0.0.1");
  await once(mock, "listening");
  const reservation = createServer().listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  const child = spawn(process.execPath, [fileURLToPath(new URL("../test-support/analyzer-server.js", import.meta.url))], {
    env: { ...process.env, PORT: String(port), DB_PATH: ":memory:", JWT_SECRET: "test-secret-with-at-least-32-characters", NODE_ENV: "test", LLM_API_KEY: "test-key", LLM_BASE_URL: `http://127.0.0.1:${mock.address().port}/v1`, DOC_FIXTURE_PORT: String(mock.address().port), YOUTUBE_API_KEY: "" },
    stdio: "ignore",
  });
  t.after(async () => { child.kill(); await new Promise((resolve) => mock.close(resolve)); });
  const base = `http://127.0.0.1:${port}/api`;
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error("Backend exited before startup");
    try { if ((await fetch(`${base}/health`)).ok) { ready = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, "Backend did not start");
  const response = await fetch(`${base}/analyze-url`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: "http://docs.example/docs" }),
  });
  assert.equal(response.status, 200);
  const graph = await response.json();
  assert.equal(graph.title, "Test docs");
  assert.deepEqual(graph.nodes.map((node) => node.anchor), ["intro", null]);
  const context = JSON.parse(prompt.messages[1].content);
  assert.equal(context.title, "Test docs");
  assert.match(context.text, /Documentation content/);
  assert.deepEqual(context.headings, [{ level: 1, text: "Introduction", anchor: "intro" }]);
  assert.match(prompt.messages[0].content, /in the document's language/);
  assert.match(prompt.messages[0].content, /\n\{\n  "title": "string",\n  "nodes": \[/);
  assert.ok(graph.documentId);
  const post = (path, body) => fetch(`${base}/${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  assert.equal((await post("analyze-url", { url: "http://docs.example/docs", language: "uk" })).status, 200);
  assert.match(prompt.messages[0].content, /in Ukrainian\./);
  for (const path of ["empty", "js"]) {
    const unreadable = await post("analyze-url", { url: `http://docs.example/${path}` });
    assert.equal(unreadable.status, 422);
    assert.equal((await unreadable.json()).code, "DOCUMENT_EMPTY");
  }
  const answer = await post("ask", { documentId: graph.documentId, topicId: "intro", question: "What does this say?" });
  assert.deepEqual(await answer.json(), { answer: "Grounded answer" });
  const questionContext = JSON.parse(prompt.messages[1].content);
  assert.match(questionContext.sourceText, /Documentation content/);
  assert.match(questionContext.roadmap, /Introduction/);
  assert.match(questionContext.roadmap, /Other topic/);
  assert.equal(questionContext.topic, "Introduction");
  assert.equal((await post("ask", { documentId: "invalid", topicId: "intro", question: "Why?" })).status, 410);
  assert.equal((await post("ask", { documentId: graph.documentId, topicId: "unknown", question: "Why?" })).status, 400);
  const videoResponse = await post("videos", { documentId: graph.documentId, topicId: "intro", language: "en" });
  assert.equal(videoResponse.status, 503);
  assert.equal((await videoResponse.json()).code, "VIDEO_NOT_CONFIGURED");
  const runAnalysis = () => fetch(`${base}/analyze-url`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: "http://docs.example/docs" }),
  });
  modelMode = "reject";
  const failed = await runAnalysis();
  assert.equal(failed.status, 502);
  const error = await failed.json();
  assert.doesNotMatch(error.error, /test-key|Mock provider/);
  assert.equal(error.nodes, undefined);
  modelMode = "auth";
  const unauthorized = await runAnalysis();
  assert.equal(unauthorized.status, 502);
  assert.match((await unauthorized.json()).error, /credentials/);
  modelMode = "duplicate";
  const invalidGraph = await runAnalysis();
  assert.equal(invalidGraph.status, 502);
  assert.equal((await invalidGraph.json()).nodes, undefined);
});
