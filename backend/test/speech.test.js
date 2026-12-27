import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { synthesizeOstap } from "../src/speech.js";

test("sends escaped text to the regional Microsoft endpoint using Ostap", async () => {
  let request;
  const audio = await synthesizeOstap("Привіт <тест> & 'світ'", { key: "test-key", region: "WestEurope" }, async (url, options) => {
    request = { url, options };
    return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/mpeg" } });
  });
  assert.deepEqual([...audio], [1, 2, 3]);
  assert.equal(request.url, "https://westeurope.tts.speech.microsoft.com/cognitiveservices/v1");
  assert.equal(request.options.redirect, "error");
  assert.equal(request.options.headers["Ocp-Apim-Subscription-Key"], "test-key");
  assert.match(request.options.body, /name="uk-UA-OstapNeural"/);
  assert.match(request.options.body, /Привіт &lt;тест&gt; &amp; &apos;світ&apos;/);
  assert.doesNotMatch(request.url, /test-key/);
});

test("rejects invalid text and configuration without contacting Microsoft", async () => {
  let called = false;
  const fetcher = async () => { called = true; };
  for (const text of ["", "a".repeat(10001), "invalid\u0001", "\ud800"]) {
    await assert.rejects(synthesizeOstap(text, { key: "key", region: "eastus" }, fetcher), { code: "SPEECH_INVALID_TEXT", status: 400 });
  }
  for (const config of [{ key: "", region: "eastus" }, { key: "key", region: "evil.example.com" }]) {
    await assert.rejects(synthesizeOstap("hello", config, fetcher), { code: "SPEECH_NOT_CONFIGURED", status: 503 });
  }
  assert.equal(called, false);
});

test("maps Microsoft failures without exposing provider responses", async () => {
  for (const [status, code] of [[401, "SPEECH_AUTH_ERROR"], [403, "SPEECH_AUTH_ERROR"], [429, "SPEECH_QUOTA"], [500, "SPEECH_UNAVAILABLE"]]) {
    await assert.rejects(
      synthesizeOstap("hello", { key: "secret", region: "eastus" }, async () => new Response("sensitive provider details", { status })),
      (error) => error.code === code && !error.message.includes("sensitive") && !error.message.includes("secret"),
    );
  }
  await assert.rejects(synthesizeOstap("hello", { key: "key", region: "eastus" }, async () => new Response("not audio")), { code: "SPEECH_UNAVAILABLE" });
  await assert.rejects(synthesizeOstap("hello", { key: "key", region: "eastus" }, async () => new Response(new Uint8Array(8 * 1024 * 1024 + 1), { headers: { "content-type": "audio/mpeg" } })), { code: "SPEECH_UNAVAILABLE" });
});

test("speech endpoint returns audio and safe configuration errors", async (t) => {
  const reservation = createServer();
  reservation.listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  const script = `
    import { app } from "./src/index.js";
    import { SpeechError } from "./src/speech.js";
    app.locals.synthesizeSpeech = async (text) => {
      if (text === "missing") throw new SpeechError("SPEECH_NOT_CONFIGURED", 503);
      return Buffer.from("audio");
    };
  `;
  const child = spawn(process.execPath, ["--input-type=module", "-e", script], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, PORT: String(port), DB_PATH: ":memory:", JWT_SECRET: "test-secret-with-at-least-32-characters", NODE_ENV: "test" },
    stdio: "ignore",
  });
  t.after(() => child.kill());
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (child.exitCode !== null) throw new Error("Backend exited before startup");
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) { ready = true; break; }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.equal(ready, true);
  const request = (text) => fetch(`http://127.0.0.1:${port}/api/speech`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }),
  });
  const response = await request("hello");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /^audio\/mpeg/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(await response.text(), "audio");
  const missing = await request("missing");
  assert.equal(missing.status, 503);
  assert.equal((await missing.json()).code, "SPEECH_NOT_CONFIGURED");
});
