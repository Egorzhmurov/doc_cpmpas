import { createHash } from "node:crypto";
import { Router } from "express";
import { load, update } from "./db/analyzer-progress-repository.js";
import { getAnalysis } from "./analysis-cache.js";
import { auth } from "./roadmap-api.js";
import { progressOwner } from "./progress-owner.js";

const router = Router();
const hash = (value) => createHash("sha256").update(value).digest("hex");
router.use(auth(false), progressOwner);

function context(req, res) {
  const analysis = getAnalysis(req.body?.documentId);
  if (!analysis) {
    res.status(410).json({ error: "Document context expired. Analyze the document again.", code: "DOCUMENT_EXPIRED" });
    return null;
  }
  const url = new URL(analysis.document.url);
  url.hash = "";
  const anchors = new Map();
  const labels = new Map();
  for (const node of analysis.graph.nodes) {
    if (node.anchor) anchors.set(node.anchor, (anchors.get(node.anchor) || 0) + 1);
    const label = node.label.trim().normalize("NFKC").toLowerCase();
    labels.set(label, (labels.get(label) || 0) + 1);
  }
  const nodes = analysis.graph.nodes.map((node) => {
    const label = node.label.trim().normalize("NFKC").toLowerCase();
    const key = node.anchor && anchors.get(node.anchor) === 1 ? `anchor:${node.anchor}` :
      labels.get(label) === 1 ? `label:${label}` : `label:${label}:${node.id}`;
    return { id: node.id, key: hash(key) };
  });
  return { owner: req.progressOwner, document: hash(url.href), nodes };
}

router.post("/progress/load", (req, res) => {
  const ctx = context(req, res);
  if (!ctx) return;
  return res.json(load(ctx));
});

router.put("/progress", (req, res) => {
  const { topicId, field, value } = req.body || {};
  if (typeof topicId !== "string" || !["completed", "favorite"].includes(field) || typeof value !== "boolean") {
    return res.status(400).json({ error: "Invalid progress update" });
  }
  const ctx = context(req, res);
  if (!ctx) return;
  const node = ctx.nodes.find((item) => item.id === topicId);
  if (!node) return res.status(400).json({ error: "Invalid document topic" });
  return res.json(update(ctx, node, field, value));
});

export default router;
