// An agent's settings live in its own package.json and .env, so the folder alone describes the agent.
// This file reads and writes those settings.
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { readEnvFile, readJson, tryReadJson, writeJson } from "./files.ts";

/** The agent's settings, all read from its package.json. */
export type AgentConfig = {
  name: string;
  description: string;
  version: string;
  /** Env vars the agent needs, from the "acris" key in package.json. */
  env: string[];
  /** A fixed host port. Without it, the CLI picks a free one. */
  port?: number;
};

export type LocalAgent = AgentConfig & { dir: string };

export const AGENT_NAME = /^[a-z][a-z0-9-]{0,62}$/;

type PackageJson = { name?: string; version?: string; description?: string; acris?: { env?: string[]; port?: number } };

const packageJsonPath = (dir: string) => join(dir, "package.json");

/** A folder is an agent when its package.json has an "acris" key. */
export function isAgentDir(dir: string): boolean {
  return Boolean(tryReadJson<PackageJson>(packageJsonPath(dir))?.acris);
}

export function readAgentConfig(dir: string): AgentConfig {
  const pkg = tryReadJson<PackageJson>(packageJsonPath(dir));
  if (!pkg?.acris) throw new Error(`${dir} is not an Acris agent. Its package.json has no "acris" key.`);
  const name = pkg.name ?? "";
  if (!AGENT_NAME.test(name)) throw new Error(`Invalid agent name "${name}" in ${dir}/package.json.`);
  const port = pkg.acris.port;
  if (port !== undefined && !(Number.isInteger(port) && port > 0 && port < 65536)) {
    throw new Error(`Invalid "acris.port" ${JSON.stringify(port)} in ${dir}/package.json.`);
  }
  return { name, description: pkg.description ?? "", version: pkg.version ?? "0.1.0", env: pkg.acris.env ?? [], port };
}

/** The agent in the folder, or null when the folder is missing or holds no valid agent. */
export function readLocalAgent(dir: string): LocalAgent | null {
  try {
    return { ...readAgentConfig(dir), dir };
  } catch {
    return null;
  }
}

/** The agents in the folder's direct subfolders, such as a repository with one folder per agent. */
export function agentsIn(dir: string): LocalAgent[] {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  return entries
    .filter((e) => e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules")
    .map((e) => readLocalAgent(join(dir, e.name)))
    .filter((a) => a !== null);
}

export function setAgentVersion(dir: string, version: string) {
  const path = packageJsonPath(dir);
  writeJson(path, { ...readJson<PackageJson>(path), version });
}

/** The agent's dependencies from its package.json, by package name. */
export function agentDependencies(dir: string): Record<string, string> {
  return readJson<{ dependencies?: Record<string, string> }>(packageJsonPath(dir)).dependencies ?? {};
}

/** The env vars in the agent's .env file. */
export function readAgentEnv(dir: string): Record<string, string> {
  return readEnvFile(join(dir, ".env"));
}
