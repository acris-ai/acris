import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";

const MAIN = join(import.meta.dirname, "../src/main.ts");
const folder = mkdtempSync(join(tmpdir(), "acris-commands-"));
after(() => rmSync(folder, { recursive: true, force: true }));

/** Runs the acris command the way a script would: no terminal, and stdin closed so a prompt would hang. */
function acris(...args: string[]) {
  const env = { ...process.env, ACRIS_WORKSPACE: "", ACRIS_SERVER_URL: "" };
  const res = spawnSync(process.execPath, ["--conditions=acris-source", MAIN, ...args, "--json"], {
    cwd: folder,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return { code: res.status, json: JSON.parse(res.stdout.toString()) as Record<string, unknown> };
}

describe("--json", () => {
  test("a command outside a workspace prints the error as JSON and exits with 1", () => {
    const { code, json } = acris("ls");
    assert.equal(code, 1);
    assert.match(String(json.error), /No Acris workspace here/);
  });

  test("status prints the snapshot as JSON", () => {
    const { code, json } = acris("status", "--workspace", folder);
    assert.equal(code, 0);
    assert.equal(json.workspace, folder);
    assert.deepEqual(json.agents, []);
  });

  test("a --workspace folder that does not exist is an error", () => {
    const missing = join(folder, "missing");
    const { code, json } = acris("status", "--workspace", missing);
    assert.equal(code, 1);
    assert.equal(json.error, `The workspace folder ${missing} does not exist.`);
  });

  test("an unknown agent is an error, not a prompt", () => {
    const { code, json } = acris("versions", "nope", "--workspace", folder);
    assert.equal(code, 1);
    assert.match(String(json.error), /Agent "nope" not found/);
  });
});
