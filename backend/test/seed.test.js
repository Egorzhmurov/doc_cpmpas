import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

test("seed is idempotent and creates a disabled author", (t) => {
  const dir = fileURLToPath(new URL("../data", import.meta.url));
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `seed-test-${randomUUID()}.db`);
  t.after(() => rmSync(path, { force: true }));
  const script = fileURLToPath(new URL("../src/seed.js", import.meta.url));
  const env = { ...process.env, DB_PATH: path, JWT_SECRET: "test-secret-with-at-least-32-characters" };
  for (let i = 0; i < 2; i++) {
    const result = spawnSync(process.execPath, [script], { env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  }
  const db = new Database(path);
  try {
    assert.deepEqual(db.prepare("SELECT title FROM roadmaps ORDER BY title").all().map((row) => row.title),
      ["Backend Fundamentals", "Cybersecurity Basics", "React Mastery"]);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM steps").get().count, 9);
    assert.equal(db.prepare("SELECT password_hash FROM users").get().password_hash, "!");
  } finally { db.close(); }
});
