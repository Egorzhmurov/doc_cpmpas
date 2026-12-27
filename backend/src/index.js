import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";
import OpenAI from "openai";
import { rateLimit } from "express-rate-limit";
import { config } from "./config.js";
import { parseUrl } from "./parser.js";
import roadmapApi from "./roadmap-api.js";
import { createVideoSearchCache } from "./videos.js";
import analyzerProgress from "./analyzer-progress.js";
import roadmapProgress from "./roadmap-progress.js";
import { synthesizeOstap } from "./speech.js";
import { registerAnalyzerRoutes } from "./routes/analyzer.js";

export const app = express();
app.set("trust proxy", config.trustProxyHops);
app.locals.parseDocument = parseUrl;
app.locals.synthesizeSpeech = synthesizeOstap;
app.locals.searchVideos = createVideoSearchCache();
const client = config.llmApiKey?.trim() ? new OpenAI({
  apiKey: config.llmApiKey,
  baseURL: config.llmBaseUrl,
  timeout: 45000,
  maxRetries: 1,
}) : null;

const limiter = (limit) => rateLimit({
  windowMs: 15 * 60 * 1000,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ error: "Too many requests. Try again later." }),
});
const authLimit = limiter(30);
const llmLimit = limiter(30);
const videoLimit = limiter(30);
const progressLimit = limiter(300);
const speechLimit = limiter(15);
morgan.token("safe-path", (req) => req.path);
app.use(helmet());
app.use(cors({ origin: config.corsOrigin }));
app.use(morgan(":method :safe-path :status :response-time ms"));
app.use(express.json({ limit: "64kb" }));
app.use("/api", (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
app.use(["/api/auth/login", "/api/auth/register"], authLimit);
app.use(["/api/ask", "/api/analyze-url"], llmLimit);
app.use("/api/videos", videoLimit);
app.use("/api/analyzer", progressLimit);
app.use("/api/roadmap-progress", progressLimit);
app.use("/api/speech", speechLimit);

app.get("/api/health", (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use("/api", roadmapApi);
app.use("/api/analyzer", analyzerProgress);
app.use("/api/roadmap-progress", roadmapProgress);

registerAnalyzerRoutes(app, client);

app.use((_req, res) => res.status(404).json({ error: "Not found" }));
app.use((err, _req, res, _next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
  if (err.type === "entity.too.large") return res.status(413).json({ error: "Request body too large" });
  console.error(err);
  return res.status(500).json({ error: "Internal server error" });
});

const port = config.port;
app.listen(port, "0.0.0.0", () => {
  console.log(`Backend listening at http://localhost:${port}`);
});
