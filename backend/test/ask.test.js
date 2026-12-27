import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

test("question endpoint validates input and sends the selected topic context to the LLM", async (t) => {
  let payload;
  const mock = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    payload = JSON.parse(Buffer.concat(chunks).toString());
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "Answer" }, finish_reason: "stop" }] }));
  });
  mock.listen(0, "127.0.0.1");
  await once(mock, "listening");
  const reservation = createServer();
  reservation.listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));

  const child = spawn(process.execPath, [fileURLToPath(new URL("../src/index.js", import.meta.url))], {
    env: { ...process.env, PORT: String(port), DB_PATH: ":memory:", JWT_SECRET: "test-secret-with-at-least-32-characters", NODE_ENV: "test", LLM_API_KEY: "test-key", LLM_BASE_URL: `http://127.0.0.1:${mock.address().port}/v1` },
    stdio: "ignore",
  });
  t.after(async () => {
    child.kill();
    await new Promise((resolve) => mock.close(resolve));
  });
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (child.exitCode !== null) throw new Error("Backend exited before startup");
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(ready, true, "Backend did not start");
  const endpoint = `http://127.0.0.1:${port}/api/ask`;
  const options = { method: "POST", headers: { "content-type": "application/json" } };
  const invalid = await fetch(endpoint, { ...options, body: "{}" });
  assert.equal(invalid.status, 400);
  const input = { title: "Docs", topic: "Routing", summary: "Routes handle requests.", question: "What is routing?" };
  const response = await fetch(endpoint, { ...options, body: JSON.stringify(input) });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { answer: "Answer" });
  assert.deepEqual(JSON.parse(payload.messages[1].content), input);
});
