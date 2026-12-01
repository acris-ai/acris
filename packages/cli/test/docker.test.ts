import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { dockerAvailable, openHome } from "../src/index.ts";

// This is the only test that builds and runs an image, so it is the one that checks the Dockerfile.
const docker = await dockerAvailable();
const workspace = mkdtempSync(join(tmpdir(), "acris-docker-"));
// Its own home, so the test never touches the user's ~/.acris.
const svc = openHome(join(workspace, "home"));
after(async () => {
  if (docker) await svc.stop("e2e").catch(() => {});
  await svc.store.close();
  rmSync(workspace, { recursive: true, force: true });
});

describe("an agent in Docker", { skip: !docker && "Docker is not running" }, () => {
  test("is created, started, called and stopped", { timeout: 300_000 }, async () => {
    await svc.create({ name: "e2e", parent: workspace });
    const { port, version } = await svc.start("e2e");

    const res = await fetch(`http://127.0.0.1:${port}/v1/tools/add`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ a: 2, b: 3 }),
    });
    assert.deepEqual(((await res.json()) as { output: unknown }).output, 5);
    // Docker reports "starting" until its first health check, so the running version is what is checked.
    assert.equal((await svc.get("e2e")).runningVersion, version);

    await svc.stop("e2e");
    assert.equal((await svc.get("e2e")).status, "stopped");
  });
});
