import { db } from "../db.js";

const upsertDocument = db.prepare(`INSERT INTO analyzer_documents (owner_id, document_hash, total_steps)
  VALUES (?, ?, ?) ON CONFLICT(owner_id, document_hash) DO UPDATE SET total_steps = excluded.total_steps,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`);
const getSteps = db.prepare("SELECT step_key, completed, favorite FROM analyzer_steps WHERE owner_id = ? AND document_hash = ?");
const setStep = db.prepare(`INSERT INTO analyzer_steps (owner_id, document_hash, step_key, completed, favorite)
  VALUES (?, ?, ?, ?, ?) ON CONFLICT(owner_id, document_hash, step_key)
  DO UPDATE SET completed = excluded.completed, favorite = excluded.favorite`);
const setCounts = db.prepare(`UPDATE analyzer_documents SET completed_steps = ?,
  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE owner_id = ? AND document_hash = ?`);
const analytics = db.prepare(`SELECT COUNT(*) AS documents, COALESCE(SUM(total_steps), 0) AS total,
  COALESCE(SUM(completed_steps), 0) AS completed FROM analyzer_documents WHERE owner_id = ?`);

function snapshot({ owner, document, nodes }) {
  const stored = new Map(getSteps.all(owner, document).map((row) => [row.step_key, row]));
  const completed = nodes.filter((node) => stored.get(node.key)?.completed).map((node) => node.id);
  const favorites = nodes.filter((node) => stored.get(node.key)?.favorite).map((node) => node.id);
  setCounts.run(completed.length, owner, document);
  return { completed, favorites, analytics: analytics.get(owner) };
}

export const load = db.transaction((ctx) => {
  upsertDocument.run(ctx.owner, ctx.document, ctx.nodes.length);
  return snapshot(ctx);
});
export const update = db.transaction((ctx, node, field, value) => {
  upsertDocument.run(ctx.owner, ctx.document, ctx.nodes.length);
  const current = getSteps.all(ctx.owner, ctx.document).find((row) => row.step_key === node.key);
  const completed = field === "completed" ? Number(value) : current?.completed || 0;
  const favorite = field === "favorite" ? Number(value) : current?.favorite || 0;
  setStep.run(ctx.owner, ctx.document, node.key, completed, favorite);
  return snapshot(ctx);
});
