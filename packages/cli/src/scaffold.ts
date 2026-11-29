// Creates a new agent folder from the template, for `acris new` and the desktop app's New agent dialog.
// The first agent also gives the workspace its starting files, such as .gitignore.
import { existsSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { AGENT_NAME, readAgentConfig, type LocalAgent } from "./agent-config.ts";
import { copyIfMissing } from "./files.ts";
import { agentPackageSpec, installDependencies } from "./install.ts";
import { AGENT_FILES, WORKSPACE_FILES } from "./paths.ts";

export const PROVIDERS = {
  anthropic: {
    pkg: "@ai-sdk/anthropic",
    fn: "anthropic",
    version: "^4.0.98",
    envKey: "ANTHROPIC_API_KEY",
    defaultModel: "claude-sonnet-5-5",
  },
  openai: { pkg: "@ai-sdk/openai", fn: "openai", version: "^4.0.110", envKey: "OPENAI_API_KEY", defaultModel: "gpt-5" },
} as const;
export type Provider = keyof typeof PROVIDERS;

export type ScaffoldInput = { name: string; description?: string; provider?: Provider; model?: string };

export async function scaffoldAgent(workspace: string, input: ScaffoldInput, onLine?: (l: string) => void): Promise<LocalAgent> {
  if (!AGENT_NAME.test(input.name)) throw new Error("Name must be lowercase letters, digits and dashes, starting with a letter.");
  const dir = join(workspace, input.name);
  if (existsSync(dir)) throw new Error(`${dir} already exists.`);

  const provider = PROVIDERS[input.provider ?? "anthropic"];
  if (!provider) throw new Error(`Unknown provider "${input.provider}".`);
  const values: Record<string, string> = {
    name: input.name,
    description: stripQuotes(input.description || "A new Acris agent."),
    providerPackage: provider.pkg,
    providerFn: provider.fn,
    providerVersion: provider.version,
    modelId: stripQuotes(input.model || provider.defaultModel),
    envKey: provider.envKey,
    agentPackageSpec: agentPackageSpec(),
  };

  await initWorkspace(workspace);
  await copyTemplate(AGENT_FILES, dir, values);
  try {
    onLine?.("Installing dependencies…");
    await installDependencies(workspace, dir, onLine);
  } catch (error) {
    // A half-made agent would block a retry with the same name.
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
  return { ...readAgentConfig(dir), dir };
}

/** The values go into quoted strings in agent.ts and package.json, so quotes and backslashes are removed. */
function stripQuotes(value: string): string {
  return value.replace(/["\\]/g, "");
}

/** Adds the workspace's starting files. A file that already exists is left alone. */
async function initWorkspace(workspace: string) {
  await mkdir(workspace, { recursive: true });
  for (const name of await readdir(WORKSPACE_FILES)) copyIfMissing(join(WORKSPACE_FILES, name), join(workspace, dotName(name)));
}

/** Copies a template folder, fills in {{placeholders}} and renames `_name` files to `.name`. */
async function copyTemplate(from: string, to: string, values: Record<string, string>) {
  await cp(from, to, { recursive: true });
  for (const entry of await readdir(to, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    const text = await readFile(file, "utf8");
    const filled = text.replace(/\{\{(\w+)\}\}/g, (match, key: string) => values[key] ?? match);
    await writeFile(file, filled);
    if (dotName(entry.name) !== entry.name) await rename(file, join(entry.parentPath, dotName(entry.name)));
  }
}

/** Template files are stored as `_name`, because npm leaves .gitignore out of a published package. */
function dotName(name: string): string {
  return name.startsWith("_") ? "." + name.slice(1) : name;
}
