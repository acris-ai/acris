// Reads and edits acris.yaml, the workspace's settings: where the database is and which Acris server keeps traces.
// Settings that belong to one agent live in that agent's package.json instead.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse, parseDocument } from "yaml";
import { copyIfMissing, readTextIfExists } from "./files.ts";
import { CONFIG_TEMPLATE } from "./paths.ts";

/** Each workspace has one config file at its root. */
export const CONFIG_FILE = "acris.yaml";

export type DatabaseConfig = {
  driver: "sqlite";
  /** Relative to the workspace folder. */
  path: string;
};

/** The team's Acris server. It keeps the traces that agents send. */
export type ServerConfig = { url: string };

export type WorkspaceConfig = { database: DatabaseConfig; server: ServerConfig | null };

/** Writes the commented default config when the workspace has none. */
export function ensureConfig(workspace: string) {
  copyIfMissing(CONFIG_TEMPLATE, join(workspace, CONFIG_FILE));
}

/** Reads and checks acris.yaml. Missing settings get their defaults. */
export function readConfig(workspace: string): WorkspaceConfig {
  const raw = parseConfig(readTextIfExists(join(workspace, CONFIG_FILE)));
  const database: DatabaseConfig = { driver: "sqlite", path: ".acris/acris.db", ...raw?.database };
  if (database.driver !== "sqlite") {
    throw new Error(`${CONFIG_FILE}: database.driver "${database.driver}" is not supported. Only "sqlite" is supported today.`);
  }
  if (typeof database.path !== "string" || !database.path) throw new Error(`${CONFIG_FILE}: database.path must be a file path.`);
  const url = raw?.server?.url;
  if (url !== undefined) checkServerUrl(url);
  return { database, server: typeof url === "string" ? { url } : null };
}

/** Sets or clears server.url in acris.yaml. The file keeps its comments. */
export function setServerUrl(workspace: string, url: string | null) {
  ensureConfig(workspace);
  const path = join(workspace, CONFIG_FILE);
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
