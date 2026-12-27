import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createVideoSearchCache, searchVideos, VideoRateLimitError } from "../src/videos.js";

test("reports provider rate and quota limits without exposing provider details", async () => {
  const input = { title: "Docs", topic: "Intro", language: "en", key: "secret" };
  for (const response of [
    new Response("sensitive provider details", { status: 429 }),
    new Response(JSON.stringify({ error: { errors: [{ reason: "quotaExceeded" }] } }), { status: 403 }),
  ]) {
    await assert.rejects(searchVideos(input, async () => response), (error) =>
      error instanceof VideoRateLimitError && !error.message.includes("sensitive") && !error.message.includes("secret"));
  }
  await assert.rejects(searchVideos(input, async () => new Response("denied", { status: 403 })),
    (error) => !(error instanceof VideoRateLimitError));
});

test("shares successful searches, expires cached results and separates language and API key", async () => {
  let time = 0;
  let count = 0;
  let resolveFirst;
  const search = createVideoSearchCache(async () => {
    count += 1;
    if (count === 1) return new Promise((resolve) => { resolveFirst = resolve; });
    return [{ title: `result ${count}` }];
  }, () => time);
  const input = { title: "Docs", topic: "Intro", language: "en", key: "key" };
  const first = search(input);
  const concurrent = search(input);
  await Promise.resolve();
  assert.equal(count, 1);
  resolveFirst([{ title: "first" }]);
  assert.deepEqual(await Promise.all([first, concurrent]), [[{ title: "first" }], [{ title: "first" }]]);
  assert.deepEqual(await search(input), [{ title: "first" }]);
  assert.equal(count, 1);
  await search({ ...input, language: "uk" });
  assert.equal(count, 2);
  time = 10 * 60 * 1000;
  await search(input);
  assert.equal(count, 3);
  await search({ ...input, key: "new-key" });
  assert.equal(count, 4);
});

test("does not cache failed searches or reuse results after a key change during an in-flight request", async () => {
  let count = 0;
  let resolveOld;
  const search = createVideoSearchCache(async ({ key }) => {
    count += 1;
    if (count === 1) throw new VideoRateLimitError();
    if (count === 2) return new Promise((resolve) => { resolveOld = resolve; });
    return [{ title: key }];
  });
  const input = { title: "Docs", topic: "Intro", language: "en", key: "old" };
  await assert.rejects(search(input), VideoRateLimitError);
  const old = search(input);
  await Promise.resolve();
  assert.deepEqual(await search({ ...input, key: "new" }), [{ title: "new" }]);
  resolveOld([{ title: "old" }]);
  await old;
  assert.deepEqual(await search({ ...input, key: "new" }), [{ title: "new" }]);
  assert.equal(count, 3);
});

test("video endpoint exposes a safe rate-limit error", async (t) => {
  const reservation = createServer().listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  const script = `
    import { app } from "./src/index.js";
    import { saveAnalysis } from "./src/analysis-cache.js";
    import { VideoRateLimitError } from "./src/videos.js";
    app.locals.searchVideos = async () => { throw new VideoRateLimitError(); };
    const id = saveAnalysis({title:"Docs",headings:[]}, {nodes:[{id:"intro",label:"Intro"}]});
    console.log("CONTEXT:" + id);
  `;
  const child = spawn(process.execPath, ["--input-type=module", "-e", script], {
    cwd: fileURLToPath(new URL("..", import.meta.url)),
    env: { ...process.env, PORT: String(port), DB_PATH: ":memory:", JWT_SECRET: "test-secret-with-at-least-32-characters", NODE_ENV: "test", YOUTUBE_API_KEY: "test-key" },
    stdio: ["ignore", "pipe", "ignore"],
  });
  t.after(() => child.kill());
  let output = "";
  child.stdout.on("data", (chunk) => { output += chunk.toString(); });
  let id;
  for (let attempt = 0; attempt < 50; attempt++) {
    if (child.exitCode !== null) throw new Error("Backend exited before startup");
    id = output.match(/CONTEXT:([A-Za-z0-9_-]+)/)?.[1];
    if (id) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(id, "Backend did not start");
  const response = await fetch(`http://127.0.0.1:${port}/api/videos`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ documentId: id, topicId: "intro", language: "en" }),
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { code: "VIDEO_RATE_LIMITED", error: "YouTube search is rate limited. Try again later." });
});

test("video search uses translated topic, rejects wrong languages, and labels uncertain languages", async () => {
  const calls = [];
  const snippets = [
    { id: "abcdefghijk", title: "React basics", date: "2024-01-01", audio: "uk-UA" },
    { id: "bcdefghijkl", title: "React lesson", date: "2025-01-01", lang: "uk" },
    { id: "cdefghijklm", title: "React example", date: "2025-02-01" },
    { id: "defghijklmn", title: "React course", date: "2025-03-01", audio: "en", lang: "uk" },
    { id: "efghijklmno", title: "React как начать", date: "2025-03-02" },
    { id: "fghijklmnop", title: "Unrelated topic", date: "2025-03-03", audio: "uk" },
  ];
  const fetcher = async (url, options) => {
    calls.push({ url: new URL(url), options });
    const body = calls.length === 1 ? { items: snippets.map(({ id }) => ({ id: { videoId: id } })) } : {
      items: snippets.map(({ id, title, date, audio, lang }) => ({
        id, snippet: { title, channelTitle: "Teacher", publishedAt: date, defaultAudioLanguage: audio, defaultLanguage: lang },
      })),
    };
    return { ok: true, json: async () => body };
  };
  const videos = await searchVideos({
    title: "Начало работы – React", topic: "React getting started",
    topicUk: "React початок роботи", language: "uk", key: "secret",
  }, fetcher);
  assert.deepEqual(videos.map((video) => [video.title, video.languageStatus]), [
    ["React example", "unknown"], ["React lesson", "metadata"], ["React basics", "audio"],
  ]);
  assert.equal(videos[0].url, "https://www.youtube.com/watch?v=cdefghijklm");
  assert.equal(calls[0].url.searchParams.get("q"), "React початок роботи українською");
  assert.equal(calls[0].url.searchParams.get("order"), "relevance");
  assert.equal(calls[0].url.searchParams.get("relevanceLanguage"), "uk");
  assert.doesNotMatch(String(calls[0].url), /secret/);
  assert.equal(calls[0].options.redirect, "error");
  assert.equal(calls[0].options.headers["x-goog-api-key"], "secret");
});

test("English searches omit unrelated localized page titles and permit unknown language", async () => {
  const calls = [];
  const fetcher = async (url) => {
    calls.push(new URL(url));
    return { ok: true, json: async () => calls.length === 1 ? { items: [
      { id: { videoId: "abcdefghijk" } }, { id: { videoId: "bcdefghijkl" } }, { id: { videoId: "cdefghijklm" } },
    ] } : { items: [
      { id: "abcdefghijk", snippet: { title: "React tutorial", channelTitle: "A", publishedAt: "2025-01-01" } },
      { id: "bcdefghijkl", snippet: { title: "React tutorial", channelTitle: "B", publishedAt: "2025-01-01", defaultLanguage: "ru" } },
      { id: "cdefghijklm", snippet: { title: "React уроки", channelTitle: "C", publishedAt: "2025-01-01" } },
    ] } };
  };
  const result = await searchVideos({ title: "Начало работы – React", topic: "React getting started", language: "en", key: "secret" }, fetcher);
  assert.equal(calls[0].searchParams.get("q"), "React getting started tutorial");
  assert.deepEqual(result.map((video) => video.languageStatus), ["unknown"]);
});

test("repeated introductory filler does not swamp translated queries", async () => {
  const queries = [];
  const fetcher = async (url) => {
    queries.push(new URL(url).searchParams.get("q"));
    return { ok: true, json: async () => ({ items: [] }) };
  };
  await searchVideos({ title: "React", topic: "React try React introduction", language: "en", key: "secret" }, fetcher);
  await searchVideos({ title: "React", topic: "React intro", topicUk: "React спробувати React вступ", language: "uk", key: "secret" }, fetcher);
  assert.deepEqual(queries, ["React introduction tutorial", "React вступ українською", "React intro українською"]);
});

test("empty video search returns an empty list without a details request", async () => {
  let calls = 0;
  const result = await searchVideos({ title: "Docs", topic: "Docs intro", language: "en", key: "secret" }, async () => {
    calls += 1;
    return { ok: true, json: async () => ({ items: [] }) };
  });
  assert.deepEqual(result, []);
  assert.equal(calls, 1);
});

test("Ukrainian search retries with the English technical phrase when translated search has no suitable matches", async () => {
  const calls = [];
  const fetcher = async (url) => {
    const request = new URL(url);
    calls.push(request);
    if (calls.length === 1) return { ok: true, json: async () => ({ items: [] }) };
    if (calls.length === 2) return { ok: true, json: async () => ({ items: [
      { id: { videoId: "abcdefghijk" } }, { id: { videoId: "bcdefghijkl" } }, { id: { videoId: "cdefghijklm" } },
    ] }) };
    return { ok: true, json: async () => ({ items: [
      { id: "abcdefghijk", snippet: { title: "List and Dict Comprehensions", channelTitle: "A", publishedAt: "2025-01-01", defaultAudioLanguage: "uk" } },
      { id: "bcdefghijkl", snippet: { title: "Python list comprehensions", channelTitle: "B", publishedAt: "2025-01-01", defaultAudioLanguage: "ru" } },
      { id: "cdefghijklm", snippet: { title: "Unrelated topic", channelTitle: "C", publishedAt: "2025-01-01", defaultAudioLanguage: "uk" } },
    ] }) };
  };
  const result = await searchVideos({
    title: "Python", topic: "Python list comprehensions", topicUk: "Python спискові включення", language: "uk", key: "secret",
  }, fetcher);
  assert.equal(calls[0].searchParams.get("q"), "Python спискові включення українською");
  assert.equal(calls[1].searchParams.get("q"), "Python list comprehensions українською");
  assert.deepEqual(result.map((video) => video.title), ["List and Dict Comprehensions"]);
});

test("Ukrainian search retries after all initial results are rejected, but avoids duplicate queries", async () => {
  const calls = [];
  const fetcher = async (url) => {
    calls.push(new URL(url));
    if (calls.length === 1) return { ok: true, json: async () => ({ items: [{ id: { videoId: "abcdefghijk" } }] }) };
    if (calls.length === 2) return { ok: true, json: async () => ({ items: [
      { id: "abcdefghijk", snippet: { title: "Python lists", channelTitle: "A", publishedAt: "2025-01-01", defaultAudioLanguage: "ru" } },
    ] }) };
    return { ok: true, json: async () => ({ items: [] }) };
  };
  const input = { title: "Python", topic: "Python lists", topicUk: "Python списки", language: "uk", key: "secret" };
  assert.deepEqual(await searchVideos(input, fetcher), []);
  assert.equal(calls.length, 3);
  let duplicateCalls = 0;
  assert.deepEqual(await searchVideos({ ...input, topicUk: "Python lists" }, async () => {
    duplicateCalls += 1;
    return { ok: true, json: async () => ({ items: [] }) };
  }), []);
  assert.equal(duplicateCalls, 1);
});
