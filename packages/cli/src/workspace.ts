// A workspace is a folder with acris.yaml at its root and one agent per subfolder. Every command runs in one.
// This file finds the workspace and lists its agents.
import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { isAgentDir, readAgentConfig, type LocalAgent } from "./agent-config.ts";
import { CONFIG_FILE } from "./config.ts";

/**
 * The workspace this command runs in: --workspace, then ACRIS_WORKSPACE, then the folder above
 * cwd that has an acris.yaml or holds the current agent. Undefined when there is none.
 */
export function findWorkspace(explicit?: string): string | undefined {
  if (explicit) return resolve(explicit);
  if (process.env.ACRIS_WORKSPACE) return resolve(process.env.ACRIS_WORKSPACE);
  let dir = process.cwd();
  while (true) {
    if (isAgentDir(dir)) return dirname(dir);
    if (existsSync(join(dir, CONFIG_FILE))) return dir;
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

/** Agents are the workspace's direct subfolders. */
export async function listAgents(workspace: string): Promise<LocalAgent[]> {
  const agents: LocalAgent[] = [];
  if (!existsSync(workspace)) return agents;
  for (const entry of await readdir(workspace, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const dir = join(workspace, entry.name);
    try {
      agents.push({ ...readAgentConfig(dir), dir });
    } catch {
      // A folder that is not an agent, or an agent with an invalid package.json, does not hide the others.
    }
  }
  return agents.sort((a, b) => a.name.localeCompare(b.name));
}
