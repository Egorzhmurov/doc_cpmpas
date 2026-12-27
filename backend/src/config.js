import dotenv from "dotenv";
import { randomBytes } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const backendDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: resolve(backendDirectory, ".env") });
dotenv.config({ path: resolve(backendDirectory, "../.env") });

let secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32 || secret === "change_this_to_a_long_random_secret") {
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET must be a non-placeholder secret of at least 32 characters in production");
  }
  console.warn("Using an ephemeral JWT secret; tokens will not survive a restart.");
  secret = randomBytes(32).toString("hex");
}

const trustProxyHops = process.env.TRUST_PROXY_HOPS || "0";
if (!/^[0-5]$/.test(trustProxyHops)) throw new Error("TRUST_PROXY_HOPS must be an integer from 0 to 5");

export const config = {
  jwtSecret: secret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  dbPath: process.env.DB_PATH === ":memory:" ? ":memory:" : resolve(backendDirectory, process.env.DB_PATH || "./data/doc_compass.db"),
  corsOrigin: process.env.CORS_ORIGIN || "http://localhost:5173",
  trustProxyHops: Number(trustProxyHops),
  get port() { return process.env.PORT || 5000; },
  get llmApiKey() { return process.env.LLM_API_KEY; },
  get llmBaseUrl() { return process.env.LLM_BASE_URL; },
  get llmModel() { return process.env.LLM_MODEL || "deepseek-chat"; },
  get youtubeApiKey() { return process.env.YOUTUBE_API_KEY; },
  get azureSpeechKey() { return process.env.AZURE_SPEECH_KEY; },
  get azureSpeechRegion() { return process.env.AZURE_SPEECH_REGION; },
};
