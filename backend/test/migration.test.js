import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

test("legacy databases migrate without losing data or relationships", (t) => {
  const backend = fileURLToPath(new URL("..", import.meta.url));
  const dir = join(backend, "data");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `migration-test-${randomUUID()}.db`);
  t.after(() => rmSync(path, { force: true }));
  const original = new Database(path);
  original.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT 'user time');
    CREATE TABLE roadmaps (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL, description TEXT, category TEXT, difficulty TEXT NOT NULL DEFAULT 'beginner',
      is_public INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT 'created', updated_at TEXT NOT NULL DEFAULT 'updated');
    CREATE TABLE steps (id INTEGER PRIMARY KEY, roadmap_id INTEGER NOT NULL REFERENCES roadmaps(id) ON DELETE CASCADE,
      title TEXT NOT NULL, description TEXT, resource_url TEXT, estimated_minutes INTEGER,
      status TEXT NOT NULL DEFAULT 'todo', notes TEXT, position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT 'created', updated_at TEXT NOT NULL DEFAULT 'updated');
    CREATE INDEX custom_roadmap_title ON roadmaps(title);
    CREATE TABLE external_refs (roadmap_id INTEGER REFERENCES roadmaps(id));
    CREATE VIEW roadmap_titles AS SELECT title FROM roadmaps;
    INSERT INTO users (id,username,email,password_hash) VALUES (10,'legacy','legacy@example.com','!');
    INSERT INTO roadmaps (id,user_id,title) VALUES (20,10,'Legacy');
    INSERT INTO steps (id,roadmap_id,title,status,notes,position) VALUES (30,20,'Existing','done','keep me',3);
    INSERT INTO steps (id,roadmap_id,title,description,resource_url,estimated_minutes,notes)
      VALUES (31,20,'Another','Details','https://example.com',90,NULL);
    INSERT INTO external_refs VALUES (20);
  `);
  original.close();
  const env = { ...process.env, DB_PATH: path, JWT_SECRET: "test-secret-with-at-least-32-characters" };
  for (let i = 0; i < 2; i++) {
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", "import { db } from './src/db.js'; db.close()"], { cwd: backend, env, encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr);
  }
  const db = new Database(path);
  try {
    assert.deepEqual(db.prepare("SELECT id,user_id,title,description,category,created_at,updated_at FROM roadmaps").get(),
      { id: 20, user_id: 10, title: "Legacy", description: "", category: "General", created_at: "created", updated_at: "updated" });
    assert.deepEqual(db.prepare("SELECT id,roadmap_id,description,resource_url,estimated_minutes,status,notes,position FROM steps ORDER BY id").all(), [
      { id: 30, roadmap_id: 20, description: "", resource_url: "", estimated_minutes: 30, status: "done", notes: "keep me", position: 3 },
      { id: 31, roadmap_id: 20, description: "Details", resource_url: "https://example.com", estimated_minutes: 90, status: "todo", notes: "", position: 0 },
    ]);
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'custom_roadmap_title'").get());
    assert.equal(db.prepare("SELECT title FROM roadmap_titles").get().title, "Legacy");
    assert.deepEqual(db.pragma("foreign_key_check"), []);
    db.prepare("INSERT INTO roadmaps (id,user_id,title) VALUES (21,10,'Default')").run();
    db.prepare("INSERT INTO steps (roadmap_id,title) VALUES (21,'Default')").run();
    assert.deepEqual(db.prepare("SELECT description,category FROM roadmaps WHERE id = 21").get(), { description: "", category: "General" });
    assert.deepEqual(db.prepare("SELECT description,resource_url,estimated_minutes,notes FROM steps WHERE roadmap_id = 21").get(),
      { description: "", resource_url: "", estimated_minutes: 30, notes: "" });
    db.pragma("foreign_keys = ON");
    db.prepare("DELETE FROM roadmaps WHERE id = 21").run();
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM steps WHERE roadmap_id = 21").get().n, 0);
  } finally { db.close(); }
});
