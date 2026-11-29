// Installs an agent's npm dependencies before each build. An agent made in a checkout of the Acris repository
// depends on @acrisai/agent packed from its sources, so changes not yet on npm reach the agent.
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { agentDependencies } from "./agent-config.ts";
import { packageVersion, readTextIfExists } from "./files.ts";
import { hasCommand, runOk } from "./process.ts";

// This is the workspace package in the repository and the installed dependency elsewhere.
const AGENT_PACKAGE_DIR = dirname(fileURLToPath(import.meta.resolve("@acrisai/agent/package.json")));
// Only a checkout of the repository has the sources. The published package has only dist/.
const FROM_SOURCE = existsSync(join(AGENT_PACKAGE_DIR, "src"));

/** The packed agent package goes here, in the workspace. The image build gets this folder as its "agent-package" context. */
export const PACKED_AGENT_DIR = ".acris/agent-package";
const TARBALL = "acrisai-agent.tgz";
// Agent folders sit directly in the workspace, so the path starts one level up.
const TARBALL_SPEC = `file:../${PACKED_AGENT_DIR}/${TARBALL}`;

/** The @acrisai/agent version a new agent depends on: the packed sources in the repository, npm elsewhere. */
export function agentPackageSpec(): string {
  return FROM_SOURCE ? TARBALL_SPEC : `^${packageVersion(AGENT_PACKAGE_DIR)}`;
}

/** Installs the agent's dependencies, so the lockfile matches what the image installs. */
export async function installDependencies(workspace: string, agentDir: string, onLine?: (l: string) => void) {
  // The image build always gets this folder, even when it stays empty.
  const packDir = join(workspace, PACKED_AGENT_DIR);
  await mkdir(packDir, { recursive: true });
  let stale = false;
  if (agentDependencies(agentDir)["@acrisai/agent"] === TARBALL_SPEC) {
    const integrity = await packAgentPackage(packDir);
    // A plain install keeps the lockfile's old checksum for a `file:` tarball. A changed tarball therefore needs --force.
    const lock = readTextIfExists(join(agentDir, packageManager() === "bun" ? "bun.lock" : "package-lock.json"));
    stale = lock !== null && !lock.includes(integrity);
  }
  await runOk(packageManager(), ["install", ...(stale ? ["--force"] : [])], { cwd: agentDir, onLine });
}

/** Packs @acrisai/agent into the folder and returns the tarball's sha512 integrity string. */
async function packAgentPackage(dir: string): Promise<string> {
  const tarball = join(dir, TARBALL);
  // An installed package is already compiled.
  if (FROM_SOURCE) await runOk(packageManager(), ["run", "build"], { cwd: AGENT_PACKAGE_DIR });
  if (packageManager() === "bun") {
    await runOk("bun", ["pm", "pack", "--quiet", "--filename", tarball], { cwd: AGENT_PACKAGE_DIR });
  } else {
    // npm names the file after the package version, so it is renamed to the fixed name.
    const out = await runOk("npm", ["pack", "--json", "--pack-destination", dir], { cwd: AGENT_PACKAGE_DIR });
    const [packed] = JSON.parse(out) as { filename: string }[];
    await rename(join(dir, packed!.filename), tarball);
  }
  const data = await readFile(tarball);
  return "sha512-" + createHash("sha512").update(data).digest("base64");
}

let detected: "bun" | "npm" | undefined;

/** Bun when it is installed, because it is much faster. npm otherwise, because it ships with Node. */
function packageManager(): "bun" | "npm" {
  detected ??= hasCommand("bun") ? "bun" : "npm";
  return detected;
}
