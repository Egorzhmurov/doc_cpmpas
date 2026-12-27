import jwt from "jsonwebtoken";

export function createAuth({ userById, config }) {
  return function auth(required = true) {
    return (req, res, next) => {
      const header = req.get("authorization");
      if (!header) return required ? res.status(401).json({ error: "Authentication required" }) : next();
      const match = /^Bearer\s+(\S+)$/i.exec(header);
      if (!match) return res.status(401).json({ error: "Invalid token" });
      let payload;
      try { payload = jwt.verify(match[1], config.jwtSecret, { algorithms: ["HS256"] }); }
      catch { return res.status(401).json({ error: "Invalid token" }); }
      if (!Number.isSafeInteger(payload.sub) || !userById.get(payload.sub)) return res.status(401).json({ error: "Invalid token" });
      req.userId = payload.sub;
      return next();
    };
  };
}
