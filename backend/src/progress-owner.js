import { createHash } from "node:crypto";
import { db } from "./db.js";

const byUser = db.prepare("SELECT id FROM analyzer_owners WHERE user_id = ?");
const byGuest = db.prepare("SELECT id FROM analyzer_owners WHERE guest_hash = ?");
const createUser = db.prepare("INSERT OR IGNORE INTO analyzer_owners (user_id) VALUES (?)");
const createGuest = db.prepare("INSERT OR IGNORE INTO analyzer_owners (guest_hash) VALUES (?)");

export function progressOwner(req, res, next) {
  if (req.userId) {
    createUser.run(req.userId);
    req.progressOwner = byUser.get(req.userId).id;
    return next();
  }
  const token = req.get("x-doc-compass-visitor");
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return res.status(401).json({ error: "A valid browser identity is required" });
  const hash = createHash("sha256").update(token).digest("hex");
  createGuest.run(hash);
  req.progressOwner = byGuest.get(hash).id;
  return next();
}
