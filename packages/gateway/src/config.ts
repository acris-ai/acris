// Reads, checks and edits gateway.yaml: the agents, MCP servers and rules. It also issues and checks tokens,
// because only their hashes are kept in the file.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parse, parseDocument, type Document } from "yaml";
import { parseEnv } from "node:util";
import { copyIfMissing, readTextIfExists } from "./files.ts";

export const CONFIG_FILE = "gateway.yaml";
// The template sits one level above both src/ and dist/.
const CONFIG_TEMPLATE = join(import.meta.dirname, "../templates", CONFIG_FILE);

export type McpServer = {
  url: string;
  /** Headers the gateway adds upstream. `${VAR}` is read from the environment, so agents never hold the key. */
  headers?: Record<string, string>;
};

export const EFFECTS = ["allow", "deny", "approve"] as const;
export type Effect = (typeof EFFECTS)[number];

/**
 * One rule. Every field except `effect` is a pattern where `*` matches any text.
 * A rule with `user` applies only when the agent acts for a matching user.
 */
export type Rule = { agent?: string; user?: string; server?: string; tools?: string[]; effect: Effect };

export type GatewayConfig = {
  host: string;
  port: number;
  /** Where the audit log is kept. A relative path starts at the config file's folder. */
  database: { driver: "sqlite"; path: string };
  /** The SHA-256 hash of the token for the audit and approval API. */
  admin: { token_sha256?: string };
  /** The agents that may call the gateway, each with the SHA-256 hash of its token. */
  agents: Record<string, { token_sha256: string }>;
  servers: Record<string, McpServer>;
  rules: Rule[];
};

export const DEFAULT_PORT = 4200;

/** Writes the commented default config when there is none. */
export function ensureConfig(path: string) {
  copyIfMissing(CONFIG_TEMPLATE, path);
}

/** Reads and checks the config. Missing settings get their defaults. */
export function readConfig(path: string): GatewayConfig {
  const raw = parseConfig(path, readTextIfExists(path));
  const config: GatewayConfig = {
    host: raw?.host ?? "127.0.0.1",
    port: raw?.port ?? DEFAULT_PORT,
    database: { driver: "sqlite", path: ".acris/gateway.db", ...raw?.database },
    admin: raw?.admin ?? {},
    agents: raw?.agents ?? {},
    servers: raw?.servers ?? {},
    rules: raw?.rules ?? [],
  };
  validate(path, config);
  return config;
}

/**
 * Changes the config through the YAML document model.
 * Editing the document instead of rewriting the file keeps the user's comments and layout.
 */
export function updateConfig(path: string, change: (doc: Document) => void) {
  ensureConfig(path);
  const doc = parseDocument(readFileSync(path, "utf8"));
  change(doc);
  // The template starts with `{}` and `[]`. Block style puts each entry on its own line.
  for (const key of ["agents", "servers", "rules"]) {
    const node = doc.get(key, true) as { flow?: boolean } | undefined;
    if (node) node.flow = false;
  }
  writeFileSync(path, doc.toString());
  validate(path, readConfig(path));
}

/** Adds or replaces a server, and optionally a rule that lets one agent call some of its tools. */
export function addServer(path: string, name: string, server: McpServer, grant?: { agent: string; tools: string[] }) {
  if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new Error("Server name must be lowercase letters, digits and dashes.");
  new URL(server.url);
  updateConfig(path, (doc) => {
    doc.setIn(["servers", name], doc.createNode(server));
    if (grant) {
      // One rule per line, like the examples in the template.
      const rule = { agent: grant.agent, server: name, tools: grant.tools, effect: "allow" };
      doc.addIn(["rules"], doc.createNode(rule, { flow: true }));
    }
  });
}

/** Creates a new token for an agent and stores its hash. Returns the token, which is shown only once. */
export function issueAgentToken(path: string, agent: string): string {
  if (!/^[a-z][a-z0-9-]*$/.test(agent)) throw new Error("Agent name must be lowercase letters, digits and dashes.");
  const token = newToken();
  updateConfig(path, (doc) => doc.setIn(["agents", agent], doc.createNode({ token_sha256: hashToken(token) })));
  return token;
}

/** Creates a new admin token and stores its hash. Returns the token, which is shown only once. */
export function issueAdminToken(path: string): string {
  const token = newToken();
  updateConfig(path, (doc) => doc.setIn(["admin", "token_sha256"], hashToken(token)));
  return token;
}

/** The config without secrets, for display. */
export function describeConfig(config: GatewayConfig) {
  return {
    agents: Object.keys(config.agents),
    servers: Object.entries(config.servers).map(([name, s]) => ({ name, url: s.url, headers: Object.keys(s.headers ?? {}) })),
    rules: config.rules,
  };
}

export function newToken(): string {
  return "acris_" + randomBytes(24).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Compares a presented token with a stored hash in constant time. */
export function tokenMatches(token: string, sha256: string | undefined): boolean {
  if (!sha256) return false;
  const a = Buffer.from(hashToken(token), "hex");
  const b = Buffer.from(sha256, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Values for `${VAR}`: the .env file next to the config, then the process environment, which wins. */
export function readVariables(path: string): Record<string, string> {
  const merged = { ...parseEnv(readTextIfExists(join(dirname(resolve(path)), ".env")) ?? ""), ...process.env };
  return Object.fromEntries(Object.entries(merged).filter((entry): entry is [string, string] => Boolean(entry[1])));
}

function parseConfig(path: string, text: string | null): Partial<GatewayConfig> | null {
  if (text === null) return null;
  try {
    return parse(text) as Partial<GatewayConfig>;
  } catch (error) {
    throw new Error(`${path} is not valid YAML: ${(error as Error).message}`);
  }
}

function validate(path: string, config: GatewayConfig) {
  if (config.database.driver !== "sqlite") throw new Error(`${path}: database.driver must be "sqlite".`);
  if (!Number.isInteger(config.port)) throw new Error(`${path}: port must be a number.`);
  for (const [name, agent] of Object.entries(config.agents)) {
    if (!/^[0-9a-f]{64}$/.test(agent?.token_sha256 ?? "")) throw new Error(`${path}: agent "${name}" needs a token_sha256.`);
  }
  for (const [name, server] of Object.entries(config.servers)) {
    if (typeof server?.url !== "string") throw new Error(`${path}: server "${name}" needs a "url".`);
  }
  if (!Array.isArray(config.rules)) throw new Error(`${path}: rules must be a list.`);
  for (const rule of config.rules) {
    if (!EFFECTS.includes(rule?.effect)) throw new Error(`${path}: a rule's "effect" must be allow, deny or approve.`);
  }
}
