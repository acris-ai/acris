// A version is the package.json semver plus a hash of the code, such as 0.1.0-a1b2c3d.
// The hash makes each version immutable: the same version always names the same code.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { DOCKERFILE } from "./paths.ts";
import { run } from "./process.ts";

export function bumpSemver(version: string, kind: "major" | "minor" | "patch"): string {
  const [major = 0, minor = 0, patch = 0] = version.split("-")[0]!.split(".").map(Number);
  if (kind === "major") return `${major + 1}.0.0`;
  if (kind === "minor") return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/**
 * Hash of everything that goes into the image, so the same code always maps to the same version.
 * It skips the package.json version, so bumping the version alone does not change the hash.
 */
export async function contentHash(dir: string): Promise<string> {
  const hash = createHash("sha256");
  hash.update(await readFile(DOCKERFILE));
  for (const path of (await imageFiles(dir)).sort()) {
    const name = relative(dir, path);
    const data = name === "package.json" ? withoutVersion(await readFile(path, "utf8")) : await readFile(path);
    hash.update(name).update("\0").update(data).update("\0");
  }
  return hash.digest("hex").slice(0, 7);
}

/** The files that go into the image. Like Dockerfile.dockerignore, it skips dotfiles and node_modules. */
async function imageFiles(dir: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await imageFiles(path)));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

function withoutVersion(packageJson: string): string {
  const { version: _, ...rest } = JSON.parse(packageJson) as { version?: string };
  return JSON.stringify(rest);
}

/** The short commit hash of the folder's git checkout, or null outside git. */
export async function gitSha(dir: string): Promise<string | null> {
  const res = await run("git", ["-C", dir, "rev-parse", "--short", "HEAD"]);
  return res.code === 0 ? res.stdout.trim() || null : null;
}
