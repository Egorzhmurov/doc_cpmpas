import { db } from "../db.js";

export const roadmap = db.prepare("SELECT id, user_id, is_public FROM roadmaps WHERE id = ?");
export const step = db.prepare("SELECT id, roadmap_id FROM steps WHERE id = ?");
export const statuses = db.prepare(`SELECT p.step_id, p.status FROM roadmap_step_progress p
  JOIN steps s ON s.id = p.step_id WHERE p.owner_id = ? AND s.roadmap_id = ?`);
export const ownerStatuses = db.prepare("SELECT id AS step_id, status FROM steps WHERE roadmap_id = ?");
export const save = db.prepare(`INSERT INTO roadmap_step_progress (owner_id, step_id, status) VALUES (?, ?, ?)
  ON CONFLICT(owner_id, step_id) DO UPDATE SET status = excluded.status`);
export const saveOwner = db.prepare("UPDATE steps SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?");
