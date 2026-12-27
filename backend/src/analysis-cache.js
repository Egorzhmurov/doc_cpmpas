import { randomBytes } from "node:crypto";

const lifetimeMs = 30 * 60 * 1000;
const limit = 100;
const documents = new Map();

export function saveAnalysis(document, graph) {
  const now = Date.now();
  for (const [id, entry] of documents) {
    if (entry.expires <= now) { clearTimeout(entry.timer); documents.delete(id); }
  }
  while (documents.size >= limit) {
    const oldest = documents.keys().next().value;
    clearTimeout(documents.get(oldest).timer);
    documents.delete(oldest);
  }
  const id = randomBytes(24).toString("base64url");
  const timer = setTimeout(() => documents.delete(id), lifetimeMs);
  timer.unref();
  documents.set(id, { document, graph, expires: now + lifetimeMs, timer });
  return id;
}

export function getAnalysis(id) {
  if (typeof id !== "string" || id.length > 100) return null;
  const entry = documents.get(id);
  if (!entry || entry.expires <= Date.now()) {
    if (entry) clearTimeout(entry.timer);
    documents.delete(id);
    return null;
  }
  return entry;
}
