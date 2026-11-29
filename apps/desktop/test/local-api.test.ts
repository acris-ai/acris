import { openWorkspace } from "@acrisai/cli";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { createLocalApi } from "../src/main/local-api.ts";

const workspace = mkdtempSync(join(tmpdir(), "acris-app-"));
const svc = openWorkspace(workspace);
const api = createLocalApi({ service: () => svc, version: "0.0.0-test" });
after(async () => {
  await svc.store.close();
  rmSync(workspace, { recursive: true, force: true });
});

const call = (method: string, path: string, body?: unknown) =>
  api.request(path, {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe("local api", () => {
  test("the infra snapshot needs no server", async () => {
    const res = await call("GET", "/api/infra");
    const infra = (await res.json()) as { workspace: string; server: { configured: boolean }; error?: string };
    // A failed route returns { error }, so the message shows why it failed.
    assert.equal(res.status, 200, infra.error);
    assert.equal(infra.workspace, workspace);
    assert.equal(infra.server.configured, false);
  });

  test("unknown agents return 404", async () => {
    assert.equal((await call("GET", "/api/agents/nope/versions")).status, 404);
  });

  test("traces say that no server is set", async () => {
    const res = await call("GET", "/api/traces");
    assert.equal(res.status, 409);
    assert.equal(((await res.json()) as { code: string }).code, "no-server");
  });

  test("the server URL is saved in acris.yaml", async () => {
    assert.equal((await call("PUT", "/api/server", { url: "http://127.0.0.1:1" })).status, 200);
    assert.deepEqual(await (await call("GET", "/api/server")).json(), { url: "http://127.0.0.1:1", fromEnv: false });
    const res = await call("GET", "/api/traces");
    assert.equal(((await res.json()) as { code: string }).code, "server-down");
    await call("PUT", "/api/server", { url: null });
  });

  test("a bad server URL is refused", async () => {
    assert.equal((await call("PUT", "/api/server", { url: "not a url" })).status, 400);
  });
});
