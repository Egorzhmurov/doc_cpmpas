import Database from "better-sqlite3";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { config } from "./config.js";
import { migrateLegacyDatabase } from "./db/migrate.js";

const schema = readFileSync(new URL("./db/schema.sql", import.meta.url), "utf8");
if (config.dbPath !== ":memory:") mkdirSync(dirname(config.dbPath), { recursive: true });
export const db = new Database(config.dbPath);
db.pragma("foreign_keys = ON");
db.exec(schema);

migrateLegacyDatabase(db, schema);
