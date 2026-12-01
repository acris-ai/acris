import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";

const MAIN = join(import.meta.dirname, "../src/main.ts");
const folder = mkdtempSync(join(tmpdir(), "acris-commands-"));
const home = join(folder, "home");
after(() => rmSync(folder, { recursive: true, force: true }));

/** Runs the acris command the way a script would: no terminal, and stdin closed so a prompt would hang. */
function acris(...args: string[]) {
  const env = { ...process.env, ACRIS_HOME: home, ACRIS_SERVER_URL: "" };
  const res = spawnSync(process.execPath, ["--conditions=acris-source", MAIN, ...args, "--json"], {
    cwd: folder,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return { code: res.status, json: JSON.parse(res.stdout.toString()) as Record<string, unknown> };
}

describe("--json", () => {
  test("agent ls works in a folder with no agents and no acris.yaml", () => {
    const { code, json } = acris("agent", "ls");
    assert.equal(code, 0);
    assert.deepEqual(json, []);
  });

  test("status prints the snapshot as JSON", () => {
    const { code, json } = acris("status");
    assert.equal(code, 0);
    assert.equal(json.home, home);
    assert.deepEqual(json.agents, []);
  });
});

// Agents read these errors to decide what to run next, so each one carries the usage and examples.
describe("errors say what to type next", () => {
  test("an unknown agent lists the known ones", () => {
    const { code, json } = acris("agent", "versions", "nope");
    assert.equal(code, 1);
    assert.equal(json.error, 'There is no agent named "nope".');
    assert.equal(json.usage, "acris agent versions [agent] [options]");
    assert.deepEqual(json.examples, ["acris agent versions jira"]);
    assert.ok((json.arguments as string[])[0]?.startsWith("agent  The agent's name"));
    assert.deepEqual(json.agents, []);
  });

  test("a missing agent outside an agent folder asks for the name", () => {
    const { code, json } = acris("agent", "watch");
    assert.equal(code, 1);
    assert.equal(json.error, "The agent's name is missing.");
    assert.ok((json.options as string[]).some((o) => o.startsWith("-d, --detach  ")));
    assert.ok((json.examples as string[]).some((e) => e.startsWith("acris agent watch jira ")));
  });

  test("a path that is not an agent folder says so", () => {
    const { code, json } = acris("agent", "watch", "./nowhere");
    assert.equal(code, 1);
    assert.equal(json.error, '"./nowhere" is not an agent folder.');
  });

  test("a missing argument gives the command's usage", () => {
    const { code, json } = acris("agent", "create");
    assert.equal(code, 1);
    assert.match(String(json.error), /missing required argument 'name'/);
    assert.equal(json.usage, "acris agent create <name> [options]");
  });

  test("a group with no command lists its commands", () => {
    const { code, json } = acris("agent");
    assert.equal(code, 1);
    assert.equal(json.error, "Choose a command.");
    assert.ok((json.commands as string[]).some((c) => c.startsWith("acris agent chat [agent] -m <text>")));
  });

  test("a typo suggests the command", () => {
    const { code, json } = acris("agent", "wach");
    assert.equal(code, 1);
    assert.match(String(json.error), /Did you mean watch\?/);
  });
});
