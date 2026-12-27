import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

test("SQLite progress persists across restart, restores by anchor, and isolates guests and accounts", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "doc-compass-progress-"));
  const dbPath = join(dir, "test.db");
  let version = 0;
  const provider = createServer(async (req, res) => {
    if (req.url === "/docs") {
      res.writeHead(200, { "content-type": "text/html" });
      res.end("<title>Private fixture</title><main><h1 id='intro'>Introduction</h1><p>Document content.</p></main>");
      return;
    }
    if (req.url !== "/v1/chat/completions") { res.writeHead(404); res.end(); return; }
    for await (const _chunk of req) {}
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
      title: "Test", nodes: [
        { id: version ? "changed-id" : "intro", label: version ? "Changed label" : "Intro", summary: "Summary", anchor: "intro" },
        { id: "other", label: "Other", summary: "Summary", anchor: null },
      ], edges: [],
    }) }, finish_reason: "stop" }] }));
  }).listen(0, "127.0.0.1");
  await once(provider, "listening");
  const reservation = createServer().listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  let child;
  const base = `http://127.0.0.1:${port}/api`;
  async function start() {
    child = spawn(process.execPath, [fileURLToPath(new URL("../test-support/analyzer-server.js", import.meta.url))], {
      env: { ...process.env, PORT: String(port), DB_PATH: dbPath, JWT_SECRET: "test-secret-with-at-least-32-characters",
        NODE_ENV: "test", LLM_API_KEY: "test-key", LLM_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1`,
        DOC_FIXTURE_PORT: String(provider.address().port) },
      stdio: "ignore",
    });
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) throw new Error("Backend exited before startup");
      try { if ((await fetch(`${base}/health`)).ok) return; } catch {}
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error("Backend did not start");
  }
  async function stop() {
    if (child && child.exitCode === null) { child.kill(); await once(child, "exit"); }
  }
  t.after(async () => {
    await stop();
    await new Promise((resolve) => provider.close(resolve));
    rmSync(dbPath, { force: true });
    rmdirSync(dir);
  });
  await start();
  const post = (path, body, identity, method = "POST") => fetch(`${base}${path}`, {
    method, headers: { "content-type": "application/json", ...identity }, body: JSON.stringify(body),
  });
  const analyze = async () => {
    const response = await post("/analyze-url", { url: "http://docs.example/docs?private=example#part" });
    assert.equal(response.status, 200);
    return response.json();
  };
  const guestA = { "x-doc-compass-visitor": "a".repeat(64) };
  const guestB = { "x-doc-compass-visitor": "b".repeat(64) };
  let graph = await analyze();
  const load = (id, identity) => post("/analyzer/progress/load", { documentId: id }, identity);
  const update = (id, topicId, field, value, identity) =>
    post("/analyzer/progress", { documentId: id, topicId, field, value }, identity, "PUT");
  assert.equal((await load(graph.documentId, {})).status, 401);
  assert.deepEqual(await (await load(graph.documentId, guestA)).json(), {
    completed: [], favorites: [], analytics: { documents: 1, total: 2, completed: 0 },
  });
  assert.equal((await update(graph.documentId, "missing", "completed", true, guestA)).status, 400);
  assert.equal((await update(graph.documentId, "intro", "completed", "true", guestA)).status, 400);
  assert.deepEqual((await (await update(graph.documentId, "intro", "completed", true, guestA)).json()).analytics,
    { documents: 1, total: 2, completed: 1 });
  await update(graph.documentId, "intro", "favorite", true, guestA);
  assert.deepEqual((await (await load(graph.documentId, guestB)).json()).completed, []);
  const register = await post("/auth/register", { username: "test", email: "test@example.com", password: "password1" });
  assert.equal(register.status, 201);
  const account = { authorization: `Bearer ${(await register.json()).token}` };
  const secondRegister = await post("/auth/register", { username: "other", email: "other@example.com", password: "password1" });
  const otherAccount = { authorization: `Bearer ${(await secondRegister.json()).token}` };
  const publicMap = await (await post("/roadmaps", { title: "Public", is_public: true }, account)).json();
  const privateMap = await (await post("/roadmaps", { title: "Private", is_public: false }, account)).json();
  const publicStep = await (await post(`/roadmaps/${publicMap.id}/steps`, { title: "First" }, account)).json();
  const progressUrl = `/roadmap-progress/${publicMap.id}`;
  const getMapProgress = (id, identity) => fetch(`${base}/roadmap-progress/${id}`, { headers: identity });
  assert.equal((await getMapProgress(publicMap.id, {})).status, 401);
  assert.equal((await getMapProgress(privateMap.id, guestA)).status, 401);
  assert.equal((await getMapProgress(privateMap.id, otherAccount)).status, 403);
  assert.equal((await post(`${progressUrl}/steps/${publicStep.id}`, { status: "done" }, guestA, "PUT")).status, 200);
  assert.deepEqual((await (await getMapProgress(publicMap.id, guestB)).json()).statuses, []);
  assert.deepEqual((await (await getMapProgress(publicMap.id, account)).json()).statuses, [{ step_id: publicStep.id, status: "todo" }]);
  const publicList = async (identity) => (await (await fetch(`${base}/roadmaps/public`, { headers: identity })).json()).find((item) => item.id === publicMap.id);
  assert.equal((await publicList(guestA)).completed_count, 1);
  assert.equal((await publicList(guestA)).progress_percent, 100);
  assert.equal((await publicList(guestB)).completed_count, 0);
  assert.equal((await publicList(account)).completed_count, 0);
  assert.equal((await post(`${progressUrl}/steps/${publicStep.id}`, { status: "done" }, account, "PUT")).status, 200);
  assert.equal((await publicList(account)).completed_count, 1);
  assert.equal((await (await getMapProgress(publicMap.id, guestB)).json()).statuses.length, 0);
  assert.equal((await post(`${progressUrl}/steps/${publicStep.id}`, { status: "todo" }, account, "PUT")).status, 200);
  assert.equal((await post(`${progressUrl}/steps/${publicStep.id}`, { status: "invalid" }, guestA, "PUT")).status, 400);
  assert.equal((await post(`${progressUrl}/steps/999999`, { status: "done" }, guestA, "PUT")).status, 404);
  assert.equal((await post(`/roadmap-progress/${privateMap.id}/steps/${publicStep.id}`, { status: "done" }, guestA, "PUT")).status, 401);
  assert.equal((await (await fetch(`${base}/roadmaps/${publicMap.id}`, { headers: account })).json()).steps[0].status, "todo");
  assert.deepEqual((await (await load(graph.documentId, account)).json()).completed, []);
  await update(graph.documentId, "other", "completed", true, account);
  assert.deepEqual((await (await load(graph.documentId, guestA)).json()).completed, ["intro"]);
  const oldId = graph.documentId;
  await stop();
  await start();
  assert.deepEqual((await (await getMapProgress(publicMap.id, guestA)).json()).statuses, [{ step_id: publicStep.id, status: "done" }]);
  assert.equal((await load(oldId, guestA)).status, 410);
  version = 1;
  graph = await analyze();
  const restored = await (await load(graph.documentId, guestA)).json();
  assert.deepEqual(restored.completed, ["changed-id"]);
  assert.deepEqual(restored.favorites, ["changed-id"]);
  assert.deepEqual(restored.analytics, { documents: 1, total: 2, completed: 1 });
  assert.deepEqual((await (await load(graph.documentId, account)).json()).completed, ["other"]);
  const db = new Database(dbPath, { readonly: true });
  try {
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM analyzer_owners").get().count, 4);
    assert.ok(db.prepare("SELECT guest_hash FROM analyzer_owners WHERE guest_hash IS NOT NULL").all().every((row) => row.guest_hash !== "a".repeat(64)));
    assert.ok(db.prepare("SELECT document_hash FROM analyzer_documents").all().every((row) => !row.document_hash.includes("docs.example")));
  } finally { db.close(); }
});
