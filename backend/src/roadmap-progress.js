import { Router } from "express";
import { roadmap, step, statuses, ownerStatuses, save, saveOwner } from "./db/roadmap-progress-repository.js";
import { auth } from "./roadmap-api.js";
import { progressOwner } from "./progress-owner.js";
import { validId } from "./utils/validation.js";

const router = Router();
router.use(auth(false), progressOwner);
function accessible(req, res, id) {
  if (!validId(id)) { res.status(400).json({ error: "Invalid roadmap ID" }); return null; }
  const row = roadmap.get(Number(id));
  if (!row) { res.status(404).json({ error: "Roadmap not found" }); return null; }
  if (!row.is_public && row.user_id !== req.userId) {
    res.status(req.userId ? 403 : 401).json({ error: req.userId ? "Forbidden" : "Authentication required" });
    return null;
  }
  return row;
}

router.get("/:id", (req, res) => {
  const row = accessible(req, res, req.params.id);
  if (!row) return;
  return res.json({ statuses: row.user_id === req.userId ? ownerStatuses.all(row.id) : statuses.all(req.progressOwner, row.id) });
});

router.put("/:id/steps/:stepId", (req, res) => {
  const row = accessible(req, res, req.params.id);
  if (!row) return;
  if (!validId(req.params.stepId) || !["todo", "in_progress", "done"].includes(req.body?.status)) {
    return res.status(400).json({ error: "Invalid progress update" });
  }
  const selected = step.get(Number(req.params.stepId));
  if (!selected || selected.roadmap_id !== row.id) return res.status(404).json({ error: "Step not found" });
  if (row.user_id === req.userId) saveOwner.run(req.body.status, selected.id);
  else save.run(req.progressOwner, selected.id, req.body.status);
  return res.json({ status: req.body.status });
});

export default router;
