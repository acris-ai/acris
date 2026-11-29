// File helpers with no Acris logic in them. The modules that use them then read as a list of steps.
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

/** The parsed file, or null when it is missing or is not valid JSON. */
export function tryReadJson<T>(path: string): T | null {
  try {
    return readJson<T>(path);
  } catch {
    return null;
  }
}

/** Writes JSON the way npm formats package.json, so a rewrite shows no formatting changes in a diff. */
export function writeJson(path: string, value: unknown): void {
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}

/** The file's text, or null when it is missing. */
export function readTextIfExists(path: string): string | null {
  return existsSync(path) ? readFileSync(path, "utf8") : null;
}

/** Copies the file unless the target exists, so the user's own changes are kept. */
export function copyIfMissing(from: string, to: string): void {
  if (!existsSync(to)) copyFileSync(from, to);
}

/**
 * Reads a .env file. A missing file reads as empty.
 * Empty values are dropped, so a `KEY=` line does not hide a key set elsewhere.
 */
export function readEnvFile(path: string): Record<string, string> {
  const text = readTextIfExists(path);
  if (text === null) return {};
  const entries = Object.entries(parseEnv(text)).filter((entry): entry is [string, string] => Boolean(entry[1]));
  return Object.fromEntries(entries);
}

/** The version field of the package.json in the folder. */
export function packageVersion(dir: string): string {
  return readJson<{ version: string }>(join(dir, "package.json")).version;
}
