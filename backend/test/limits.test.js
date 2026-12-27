import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

test("login, LLM and video requests have independent limits without restricting health checks", async (t) => {
  const reservation = createServer().listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  const child = spawn(process.execPath, [fileURLToPath(new URL("../src/index.js", import.meta.url))], {
    env: { ...process.env, PORT: String(port), DB_PATH: ":memory:", JWT_SECRET: "test-secret-with-at-least-32-characters", LLM_API_KEY: "", NODE_ENV: "test", TRUST_PROXY_HOPS: "1" },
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
  const missingKey = await fetch(`${base}/analyze-url`, {
    method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.1" },
    body: JSON.stringify({ url: "https://example.com/docs" }),
  });
  assert.equal(missingKey.status, 503);
  assert.equal((await missingKey.json()).code, "LLM_NOT_CONFIGURED");
  const options = { method: "POST", headers: { "content-type": "application/json" }, body: "{}" };
  for (const endpoint of ["/auth/login", "/ask"]) {
    for (let i = 0; i < 30; i++) {
      assert.equal((await fetch(base + endpoint, options)).status, 400);
    }
    const limited = await fetch(base + endpoint, options);
    assert.equal(limited.status, 429);
    assert.equal((await limited.json()).error, "Too many requests. Try again later.");
  }
  for (let i = 0; i < 30; i++) {
    assert.equal((await fetch(`${base}/videos`, options)).status, 410);
  }
  assert.equal((await fetch(`${base}/videos`, options)).status, 429);
  const differentClient = await fetch(`${base}/auth/login`, { ...options, headers: { ...options.headers, "x-forwarded-for": "203.0.113.4" } });
  assert.equal(differentClient.status, 400);
  assert.equal((await fetch(`${base}/health`)).status, 200);
});
