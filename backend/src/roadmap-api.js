import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { config } from "./config.js";
import { progressOwner } from "./progress-owner.js";
import { createAuth } from "./middleware/auth.js";
import { validId } from "./utils/validation.js";
import {
  userById, roadmapById, stepById, createUser, findLoginUser, listPublicRoadmaps,
  completedRoadmaps, listOwnedRoadmaps, listSteps, update, createRoadmap, deleteRoadmap,
  clone, nextStepPosition, createStep, deleteStep,
} from "./db/roadmap-repository.js";

const router = Router();
const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const error = (res, status, message) => res.status(status).json({ error: message });
const publicRoadmap = (row) => ({ ...row, is_public: Boolean(row.is_public) });
const text = (value, max, required = false) =>
  typeof value === "string" && value.length <= max && (!required || Boolean(value.trim()));
const validUrl = (value) => {
  if (value === "") return true;
  if (!text(value, 2048)) return false;
  try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; }
};

export const auth = createAuth({ userById, config });
const tokenFor = (id) => jwt.sign({ sub: id }, config.jwtSecret, { expiresIn: config.jwtExpiresIn, algorithm: "HS256" });

router.post("/auth/register", asyncRoute(async (req, res) => {
  const { username, email, password } = req.body || {};
  if (!text(username, 80, true) || !text(email, 254, true) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      typeof password !== "string" || password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    return error(res, 400, "Valid username, email and password (8–72 bytes) are required");
  }
  const hash = await bcrypt.hash(password, 10);
  try {
    const result = createUser(username.trim(), email.trim().toLowerCase(), hash);
    const user = userById.get(result.lastInsertRowid);
    return res.status(201).json({ token: tokenFor(user.id), user });
  } catch (err) {
    if (err.code?.startsWith("SQLITE_CONSTRAINT_UNIQUE")) return error(res, 409, "Username or email already exists");
    throw err;
  }
}));

router.post("/auth/login", asyncRoute(async (req, res) => {
  const { username, email, password } = req.body || {};
  const identity = email ?? username;
  if (!text(identity, 254, true) || typeof password !== "string" || !password || Buffer.byteLength(password, "utf8") > 72) {
    return error(res, 400, "Email or username and password are required");
  }
  const field = email !== undefined ? "email" : "username";
  const user = findLoginUser(field, identity.trim());
  if (!user || user.password_hash === "!" || !await bcrypt.compare(password, user.password_hash)) return error(res, 401, "Invalid credentials");
  return res.json({ token: tokenFor(user.id), user: userById.get(user.id) });
}));
router.get("/auth/me", auth(), (req, res) => res.json(userById.get(req.userId)));

router.get("/roadmaps/public", auth(false), (req, res, next) => {
  if (req.userId || req.get("x-doc-compass-visitor")) return progressOwner(req, res, next);
  return next();
}, (req, res) => {
  const { search = "", category = "" } = req.query;
  if (!text(search, 200) || !text(category, 100)) return error(res, 400, "Invalid search or category");
  const escaped = search.replace(/[\\%_]/g, "\\$&");
  const rows = listPublicRoadmaps(escaped, category);
  if (req.progressOwner) {
    const completedByRoadmap = new Map(completedRoadmaps(req.progressOwner)
      .map((item) => [item.roadmap_id, item.completed]));
    for (const row of rows) {
      if (row.user_id === req.userId) continue;
      row.completed_count = completedByRoadmap.get(row.id) || 0;
      row.progress_percent = row.step_count ? Math.round(10000 * row.completed_count / row.step_count) / 100 : 0;
    }
  }
  return res.json(rows.map(publicRoadmap));
});
router.get("/roadmaps", auth(), (req, res) => {
  const rows = listOwnedRoadmaps(req.userId);
  return res.json(rows.map(publicRoadmap));
});

function getRoadmap(req, res, ownerOnly = false) {
  const id = req.params.id || req.params.roadmapId;
  if (!validId(id)) { error(res, 400, "Invalid roadmap ID"); return null; }
  const roadmap = roadmapById.get(Number(id));
  if (!roadmap) { error(res, 404, "Roadmap not found"); return null; }
  if (ownerOnly && roadmap.user_id !== req.userId) { error(res, 403, "Forbidden"); return null; }
  if (!ownerOnly && !roadmap.is_public && roadmap.user_id !== req.userId) {
    error(res, req.userId ? 403 : 401, req.userId ? "Forbidden" : "Authentication required");
    return null;
  }
  return roadmap;
}
router.get("/roadmaps/:id", auth(false), (req, res) => {
  const roadmap = getRoadmap(req, res);
  if (!roadmap) return;
  const steps = listSteps(roadmap.id);
  if (roadmap.user_id !== req.userId) steps.forEach((step) => { step.notes = ""; });
  return res.json({ ...publicRoadmap(roadmap), steps });
});

const roadmapFields = {
  title: (v) => text(v, 200, true),
  description: (v) => text(v, 5000),
  category: (v) => text(v, 100),
  difficulty: (v) => ["beginner", "intermediate", "advanced"].includes(v),
  is_public: (v) => typeof v === "boolean",
};
const stepFields = {
  title: (v) => text(v, 200, true),
  description: (v) => text(v, 5000),
  resource_url: validUrl,
  estimated_minutes: (v) => Number.isSafeInteger(v) && v >= 0,
  status: (v) => ["todo", "in_progress", "done"].includes(v),
  notes: (v) => text(v, 10000),
  position: (v) => Number.isSafeInteger(v) && v >= 0,
};
function validate(body, fields, requireTitle = false) {
  return body && typeof body === "object" && !Array.isArray(body) &&
    (!requireTitle || Object.hasOwn(body, "title")) &&
    Object.keys(body).length > 0 &&
    Object.entries(body).every(([key, value]) => Object.hasOwn(fields, key) && fields[key](value));
}
router.post("/roadmaps", auth(), (req, res) => {
  if (!validate(req.body, roadmapFields, true)) return error(res, 400, "Invalid roadmap fields");
  const body = req.body;
  const result = createRoadmap(req.userId, body);
  return res.status(201).json(publicRoadmap(roadmapById.get(result.lastInsertRowid)));
});
router.put("/roadmaps/:id", auth(), (req, res) => {
  const roadmap = getRoadmap(req, res, true);
  if (!roadmap) return;
  if (!validate(req.body, roadmapFields)) return error(res, 400, "Invalid roadmap fields");
  update("roadmaps", roadmap.id, req.body);
  return res.json(publicRoadmap(roadmapById.get(roadmap.id)));
});
router.delete("/roadmaps/:id", auth(), (req, res) => {
  const roadmap = getRoadmap(req, res, true);
  if (!roadmap) return;
  deleteRoadmap(roadmap.id);
  return res.json({ message: "Roadmap deleted" });
});
router.post("/roadmaps/:id/clone", auth(), (req, res) => {
  if (!validId(req.params.id)) return error(res, 400, "Invalid roadmap ID");
  const roadmap = roadmapById.get(Number(req.params.id));
  if (!roadmap) return error(res, 404, "Roadmap not found");
  if (!roadmap.is_public) return error(res, 403, "Only public roadmaps can be cloned");
  const id = clone(roadmap, req.userId);
  return res.status(201).json({ ...publicRoadmap(roadmapById.get(id)), steps: listSteps(id) });
});
router.post("/roadmaps/:roadmapId/steps", auth(), (req, res) => {
  const roadmap = getRoadmap(req, res, true);
  if (!roadmap) return;
  if (!validate(req.body, stepFields, true)) return error(res, 400, "Invalid step fields");
  const b = req.body;
  const position = b.position ?? nextStepPosition(roadmap.id);
  const id = createStep(roadmap.id, b, position);
  return res.status(201).json(stepById.get(id));
});
function getOwnedStep(req, res) {
  if (!validId(req.params.id)) { error(res, 400, "Invalid step ID"); return null; }
  const step = stepById.get(Number(req.params.id));
  if (!step) { error(res, 404, "Step not found"); return null; }
  if (roadmapById.get(step.roadmap_id).user_id !== req.userId) { error(res, 403, "Forbidden"); return null; }
  return step;
}
router.put("/steps/:id", auth(), (req, res) => {
  const step = getOwnedStep(req, res);
  if (!step) return;
  if (!validate(req.body, stepFields)) return error(res, 400, "Invalid step fields");
  update("steps", step.id, req.body);
  return res.json(stepById.get(step.id));
});
router.patch("/steps/:id/status", auth(), (req, res) => {
  const step = getOwnedStep(req, res);
  if (!step) return;
  if (!validate(req.body, { status: stepFields.status }) || !Object.hasOwn(req.body, "status")) return error(res, 400, "Invalid status");
  update("steps", step.id, req.body);
  return res.json(stepById.get(step.id));
});
router.delete("/steps/:id", auth(), (req, res) => {
  const step = getOwnedStep(req, res);
  if (!step) return;
  deleteStep(step.id);
  return res.json({ message: "Step deleted" });
});
export default router;
