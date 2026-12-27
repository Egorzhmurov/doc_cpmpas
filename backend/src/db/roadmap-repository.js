import { db } from "../db.js";

export const userById = db.prepare("SELECT id, username, email FROM users WHERE id = ?");
export const roadmapById = db.prepare("SELECT * FROM roadmaps WHERE id = ?");
export const stepById = db.prepare("SELECT * FROM steps WHERE id = ?");

export function createUser(username, email, hash) {
  return db.prepare("INSERT INTO users (username,email,password_hash) VALUES (?,?,?)")
    .run(username, email, hash);
}

export function findLoginUser(field, identity) {
  return db.prepare(`SELECT id, username, email, password_hash FROM users WHERE ${field} = ?`).get(identity);
}

const listFields = `
  r.*, u.username AS author_username, COUNT(s.id) AS step_count,
  COALESCE(SUM(CASE WHEN s.status = 'done' THEN 1 ELSE 0 END), 0) AS completed_count,
  CASE WHEN COUNT(s.id) = 0 THEN 0
    ELSE ROUND(100.0 * SUM(CASE WHEN s.status = 'done' THEN 1 ELSE 0 END) / COUNT(s.id), 2) END AS progress_percent
`;

export function listPublicRoadmaps(escaped, category) {
  return db.prepare(`SELECT ${listFields} FROM roadmaps r JOIN users u ON u.id = r.user_id
    LEFT JOIN steps s ON s.roadmap_id = r.id WHERE r.is_public = 1
    AND (r.title LIKE ? ESCAPE '\\' OR COALESCE(r.description,'') LIKE ? ESCAPE '\\')
    AND (? = '' OR r.category = ? COLLATE NOCASE) GROUP BY r.id ORDER BY r.created_at DESC, r.id DESC`)
    .all(`%${escaped}%`, `%${escaped}%`, category, category);
}

export function completedRoadmaps(owner) {
  return db.prepare(`SELECT s.roadmap_id, COUNT(*) AS completed
      FROM roadmap_step_progress p JOIN steps s ON s.id = p.step_id
      WHERE p.owner_id = ? AND p.status = 'done' GROUP BY s.roadmap_id`).all(owner);
}

export function listOwnedRoadmaps(userId) {
  return db.prepare(`SELECT ${listFields} FROM roadmaps r JOIN users u ON u.id = r.user_id
    LEFT JOIN steps s ON s.roadmap_id = r.id WHERE r.user_id = ? GROUP BY r.id ORDER BY r.created_at DESC, r.id DESC`).all(userId);
}

export function listSteps(roadmapId) {
  return db.prepare("SELECT * FROM steps WHERE roadmap_id = ? ORDER BY position, id").all(roadmapId);
}

function values(body) {
  return Object.values(body).map((value) => typeof value === "boolean" ? Number(value) : value);
}

export function update(table, id, body) {
  const columns = Object.keys(body);
  db.prepare(`UPDATE ${table} SET ${columns.map((key) => `${key} = ?`).join(", ")},
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`).run(...values(body), id);
}

export function createRoadmap(userId, body) {
  return db.prepare("INSERT INTO roadmaps (user_id,title,description,category,difficulty,is_public) VALUES (?,?,?,?,?,?)")
    .run(userId, body.title.trim(), body.description ?? "", body.category ?? "General", body.difficulty ?? "beginner", Number(body.is_public ?? false));
}

export function deleteRoadmap(id) {
  db.prepare("DELETE FROM roadmaps WHERE id = ?").run(id);
}

export const clone = db.transaction((roadmap, userId) => {
  const id = db.prepare("INSERT INTO roadmaps (user_id,title,description,category,difficulty,is_public) VALUES (?,?,?,?,?,0)")
    .run(userId, roadmap.title, roadmap.description, roadmap.category, roadmap.difficulty).lastInsertRowid;
  db.prepare(`INSERT INTO steps (roadmap_id,title,description,resource_url,estimated_minutes,status,notes,position)
    SELECT ?,title,description,resource_url,estimated_minutes,'todo','',position FROM steps WHERE roadmap_id = ?`).run(id, roadmap.id);
  return id;
});

export function nextStepPosition(roadmapId) {
  return db.prepare("SELECT COALESCE(MAX(position), -1) + 1 AS next FROM steps WHERE roadmap_id = ?").get(roadmapId).next;
}

export function createStep(roadmapId, body, position) {
  return db.prepare(`INSERT INTO steps (roadmap_id,title,description,resource_url,estimated_minutes,status,notes,position)
    VALUES (?,?,?,?,?,?,?,?)`).run(roadmapId, body.title.trim(), body.description ?? "", body.resource_url ?? "", body.estimated_minutes ?? 30, body.status ?? "todo", body.notes ?? "", position).lastInsertRowid;
}

export function deleteStep(id) {
  db.prepare("DELETE FROM steps WHERE id = ?").run(id);
}
