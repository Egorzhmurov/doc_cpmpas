import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

test("roadmap API enforces access, validates data and clones private progress safely", async (t) => {
  const reservation = createServer().listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  const child = spawn(process.execPath, [fileURLToPath(new URL("../src/index.js", import.meta.url))], {
    env: { ...process.env, PORT: String(port), DB_PATH: ":memory:", JWT_SECRET: "test-secret-with-at-least-32-characters", LLM_API_KEY: "", NODE_ENV: "test" },
    stdio: "ignore",
  });
  t.after(() => child.kill());
  const base = `http://127.0.0.1:${port}/api`;
  let ready = false;
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error("Backend exited before startup");
    try { if ((await fetch(`${base}/health`)).ok) { ready = true; break; } } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready);
  async function request(path, method = "GET", data, token) {
    const response = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    return { status: response.status, body: await response.json() };
  }
  const health = await request("/health");
  assert.equal(health.body.status, "ok");
  assert.ok(!Number.isNaN(Date.parse(health.body.timestamp)));
  const askUnavailable = await request("/ask", "POST", { title: "x", topic: "y", summary: "", question: "z" });
  assert.equal(askUnavailable.status, 503);
  assert.equal(askUnavailable.body.code, "LLM_NOT_CONFIGURED");
  const analysisUnavailable = await request("/analyze-url", "POST", { url: "https://react.dev/learn" });
  assert.equal(analysisUnavailable.status, 503);
  assert.equal(analysisUnavailable.body.code, "LLM_NOT_CONFIGURED");
  assert.equal((await request("/auth/register", "POST", { username: "bad", email: "wrong", password: "short" })).status, 400);
  const alice = await request("/auth/register", "POST", { username: "alice", email: "Alice@example.com", password: "password1" });
  const bob = await request("/auth/register", "POST", { username: "bob", email: "bob@example.com", password: "password2" });
  assert.equal(alice.status, 201);
  assert.deepEqual(Object.keys(alice.body.user).sort(), ["email", "id", "username"]);
  assert.equal((await request("/auth/register", "POST", { username: "ALICE", email: "other@example.com", password: "password1" })).status, 409);
  assert.equal((await request("/auth/login", "POST", { email: "alice@example.com", password: "wrongpass" })).status, 401);
  assert.equal((await request("/auth/login", "POST", { email: "alice@example.com", password: "password1" })).status, 200);
  const a = alice.body.token, b = bob.body.token;
  assert.equal((await request("/auth/me")).status, 401);
  assert.equal((await request("/auth/me", "GET", undefined, "bad")).status, 401);
  assert.deepEqual((await request("/auth/me", "GET", undefined, a)).body, alice.body.user);
  assert.equal((await request("/roadmaps", "POST", { title: " ", difficulty: "bad" }, a)).status, 400);
  const defaults = await request("/roadmaps", "POST", { title: "Defaults" }, a);
  assert.equal(defaults.status, 201);
  assert.equal(defaults.body.description, "");
  assert.equal(defaults.body.category, "General");
  for (const field of ["description", "category"]) {
    assert.equal((await request("/roadmaps", "POST", { title: "bad", [field]: null }, a)).status, 400);
    assert.equal((await request(`/roadmaps/${defaults.body.id}`, "PUT", { [field]: null }, a)).status, 400);
  }
  const defaultStep = await request(`/roadmaps/${defaults.body.id}/steps`, "POST", { title: "Defaults" }, a);
  assert.equal(defaultStep.status, 201);
  assert.deepEqual(
    [defaultStep.body.description, defaultStep.body.resource_url, defaultStep.body.estimated_minutes, defaultStep.body.notes],
    ["", "", 30, ""],
  );
  for (const field of ["description", "resource_url", "estimated_minutes", "notes"]) {
    assert.equal((await request(`/roadmaps/${defaults.body.id}/steps`, "POST", { title: "bad", [field]: null }, a)).status, 400);
    assert.equal((await request(`/steps/${defaultStep.body.id}`, "PUT", { [field]: null }, a)).status, 400);
  }
  const zeroStep = await request(`/roadmaps/${defaults.body.id}/steps`, "POST", { title: "Zero", estimated_minutes: 0, notes: "" }, a);
  assert.equal(zeroStep.body.estimated_minutes, 0);
  assert.equal(zeroStep.body.notes, "");
  assert.equal((await request(`/roadmaps/${defaults.body.id}`, "DELETE", undefined, a)).status, 200);
  const created = await request("/roadmaps", "POST", { title: "API learning", description: "Useful", category: "Backend", is_public: true }, a);
  assert.equal(created.status, 201);
  const id = created.body.id;
  assert.equal((await request(`/roadmaps/${id}`, "PUT", { title: "stolen" }, b)).status, 403);
  assert.equal((await request(`/roadmaps/${id}/steps`, "POST", { title: "stolen" }, b)).status, 403);
  assert.equal((await request(`/roadmaps/${id}/steps`, "POST", { title: "bad", resource_url: "javascript:alert(1)" }, a)).status, 400);
  const step = await request(`/roadmaps/${id}/steps`, "POST", { title: "Learn HTTP", notes: "private note", position: 2, estimated_minutes: 30 }, a);
  assert.equal(step.status, 201);
  assert.equal(step.body.notes, "private note");
  const second = await request(`/roadmaps/${id}/steps`, "POST", { title: "Read docs", position: 1 }, a);
  assert.equal((await request(`/steps/${step.body.id}/status`, "PATCH", { status: "done" }, b)).status, 403);
  assert.equal((await request(`/steps/${step.body.id}/status`, "PATCH", { status: "invalid" }, a)).status, 400);
  assert.equal((await request(`/steps/${step.body.id}/status`, "PATCH", { status: "done" }, a)).status, 200);
  const own = await request("/roadmaps", "GET", undefined, a);
  assert.equal(own.body[0].progress_percent, 50);
  const list = await request("/roadmaps/public?search=learning&category=backend");
  assert.equal(list.body.length, 1);
  assert.equal(list.body[0].author_username, "alice");
  assert.equal(list.body[0].step_count, 2);
  assert.equal(list.body[0].completed_count, 1);
  assert.deepEqual((await request("/roadmaps/public?search=%25")).body, []);
  const detail = await request(`/roadmaps/${id}`);
  assert.deepEqual(detail.body.steps.map((item) => item.id), [second.body.id, step.body.id]);
  assert.equal(detail.body.steps[1].notes, "");
  assert.equal((await request(`/roadmaps/${id}`, "GET", undefined, a)).body.steps[1].notes, "private note");
  const cloned = await request(`/roadmaps/${id}/clone`, "POST", {}, b);
  assert.equal(cloned.status, 201);
  assert.equal(cloned.body.is_public, false);
  assert.ok(cloned.body.steps.every((item) => item.status === "todo" && item.notes === ""));
  assert.equal((await request(`/roadmaps/${cloned.body.id}`)).status, 401);
  assert.equal((await request(`/roadmaps/${cloned.body.id}`, "GET", undefined, a)).status, 403);
  assert.equal((await request(`/roadmaps/${cloned.body.id}/clone`, "POST", {}, a)).status, 403);
  assert.equal((await request(`/steps/${second.body.id}`, "PUT", { notes: "new", position: 3 }, a)).body.notes, "new");
  assert.equal((await request(`/steps/${second.body.id}`, "DELETE", undefined, b)).status, 403);
  assert.equal((await request(`/steps/${second.body.id}`, "DELETE", undefined, a)).status, 200);
  assert.equal((await request(`/roadmaps/${id}`, "DELETE", undefined, a)).status, 200);
  assert.equal((await request(`/steps/${step.body.id}`, "DELETE", undefined, a)).status, 404);
  assert.equal((await request("/roadmaps/not-a-number")).status, 400);
});
