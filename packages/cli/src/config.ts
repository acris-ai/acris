// Reads and edits acris.yaml, which has two levels. The user's file is ~/.acris/acris.yaml and names the
// database and a default server. A project's acris.yaml sits in a folder above its agents, is committed
// with them, and names the team's server.
// Settings that belong to one agent live in that agent's package.json instead.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parse, parseDocument } from "yaml";
import { copyIfMissing, readTextIfExists } from "./files.ts";
import { acrisHome } from "./home.ts";
import { CONFIG_TEMPLATE } from "./paths.ts";

export const CONFIG_FILE = "acris.yaml";

export type DatabaseConfig = {
  driver: "sqlite";
  /** Relative to the folder that holds acris.yaml. */
  path: string;
};

/** The team's Acris server. It keeps the traces that agents send. */
export type ServerConfig = { url: string };

export type AcrisConfig = { database: DatabaseConfig; server: ServerConfig | null };

/** Writes the commented default config when the folder has none. */
export function ensureConfig(dir: string) {
  copyIfMissing(CONFIG_TEMPLATE, join(dir, CONFIG_FILE));
}

/** Reads and checks the acris.yaml in the folder. Missing settings get their defaults. */
export function readConfig(dir: string): AcrisConfig {
  const raw = parseConfig(readTextIfExists(join(dir, CONFIG_FILE)));
  const database: DatabaseConfig = { driver: "sqlite", path: "acris.db", ...raw?.database };
  if (database.driver !== "sqlite") {
    throw new Error(`${CONFIG_FILE}: database.driver "${database.driver}" is not supported. Only "sqlite" is supported today.`);
  }
  if (typeof database.path !== "string" || !database.path) throw new Error(`${CONFIG_FILE}: database.path must be a file path.`);
  const url = raw?.server?.url;
  if (url !== undefined) checkServerUrl(url);
  return { database, server: typeof url === "string" ? { url } : null };
}

/**
 * The server for work that starts in this folder. The nearest acris.yaml at or above it wins, so a project
 * file overrides the user's. The user's file is the fallback.
 */
export function serverConfig(from: string): ServerConfig | null {
  for (let dir = from; ; dir = dirname(dir)) {
    if (existsSync(join(dir, CONFIG_FILE))) {
      const server = readConfig(dir).server;
      if (server) return server;
      break;
    }
    if (dirname(dir) === dir) break;
  }
  return readConfig(acrisHome()).server;
}

/** Sets or clears server.url in the folder's acris.yaml. The file keeps its comments. */
export function setServerUrl(dir: string, url: string | null) {
  ensureConfig(dir);
  const path = join(dir, CONFIG_FILE);
  const doc = parseDocument(readFileSync(path, "utf8"));
  if (url === null) {
    doc.deleteIn(["server"]);
  } else {
    checkServerUrl(url);
    doc.setIn(["server", "url"], url);
  }
  writeFileSync(path, doc.toString());
}

type RawConfig = { database?: Partial<DatabaseConfig>; server?: { url?: unknown } | null } | null;

function parseConfig(text: string | null): RawConfig {
  if (text === null) return null;
  try {
    return parse(text) as RawConfig;
  } catch (error) {
    throw new Error(`${CONFIG_FILE} is not valid YAML: ${(error as Error).message}`);
  }
}

function checkServerUrl(url: unknown): asserts url is string {
  if (typeof url !== "string" || !/^https?:\/\/[^/\s]+/.test(url)) {
    throw new Error(`${CONFIG_FILE}: server.url must be an http or https URL, like https://acris.example.com.`);
  }
}
