import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { once } from "node:events";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import {
  bumpSemver,
  ConflictError,
  contentHash,
  inspectInfra,
  openHome,
  readAgentConfig,
  readConfig,
  serverConnection,
  setAgentVersion,
  setServerUrl,
  traceEnv,
  type LocalAgent,
} from "../src/index.ts";
import { isPortFree } from "../src/ports.ts";

// ACRIS_HOME keeps the tests away from the user's own ~/.acris.
const home = mkdtempSync(join(tmpdir(), "acris-home-"));
process.env.ACRIS_HOME = home;
// The folder the tests create agents in.
const workspace = mkdtempSync(join(tmpdir(), "acris-test-"));
const svc = openHome();
after(async () => {
  await svc.store.close();
  rmSync(workspace, { recursive: true, force: true });
  rmSync(home, { recursive: true, force: true });
});

describe("versions and rollback", () => {
  test("bumpSemver", () => {
    assert.equal(bumpSemver("0.1.0", "patch"), "0.1.1");
    assert.equal(bumpSemver("0.1.9", "minor"), "0.2.0");
    assert.equal(bumpSemver("1.2.3", "major"), "2.0.0");
  });

  test("rollback picks the previous deployed version", async () => {
    mkdirSync(join(workspace, "rb"));
    writeFileSync(join(workspace, "rb/package.json"), JSON.stringify({ name: "rb", acris: {} }));
    await svc.add(join(workspace, "rb"));
    for (const v of ["0.1.0-aaa", "0.1.1-bbb"]) {
      await svc.store.addVersion({
        agent: "rb",
        version: v,
        semver: v.split("-")[0]!,
        content_hash: v.split("-")[1]!,
        git_sha: null,
        image: `acris/rb:${v}`,
        created_at: Date.now(),
      });
    }
    await svc.store.addDeployment({ agent: "rb", env: "local", action: "start", version: "0.1.0-aaa", port: 8100, actor: "t" });
    await svc.store.addDeployment({ agent: "rb", env: "local", action: "start", version: "0.1.1-bbb", port: 8100, actor: "t" });

    // Deploying needs Docker, so the test records what rollback would deploy instead.
    let deployed: unknown;
    Object.assign(svc, { deploy: async (name: string, version: string, action: string) => (deployed = { name, version, action }) });
    await svc.rollback("rb");
    assert.deepEqual(deployed, { name: "rb", version: "0.1.0-aaa", action: "rollback" });
    assert.equal((await svc.history("rb")).current, "0.1.1-bbb");
    rmSync(join(workspace, "rb"), { recursive: true });
  });
});

describe("scaffold", () => {
  test("creates an agent from the template", { timeout: 60_000 }, async () => {
    await svc.create({ name: "hello", description: "Says hello.", provider: "anthropic", parent: workspace });

    const dir = join(workspace, "hello");
    const files = readdirSync(dir).sort();
    // The lockfile is bun.lock or package-lock.json, depending on which package manager is installed.
    assert.deepEqual(
      files.filter((f) => !/lock/.test(f)),
      [".env", ".gitignore", "agent.ts", "node_modules", "package.json", "tsconfig.json"],
    );
    assert.ok(files.includes("bun.lock") || files.includes("package-lock.json"));
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    assert.equal(pkg.name, "hello");
    assert.equal(pkg.version, "0.1.0");
    assert.equal(pkg.description, "Says hello.");
    assert.deepEqual(pkg.acris, { env: ["ANTHROPIC_API_KEY"] });
    const agentTs = readFileSync(join(dir, "agent.ts"), "utf8");
    assert.ok(agentTs.includes('anthropic("claude-sonnet-5-5")'));
    assert.ok(!agentTs.includes("{{"));
    assert.ok(existsSync(join(home, "acris.yaml")));
    assert.ok(existsSync(join(home, "acris.db")));
    assert.ok(!existsSync(join(workspace, "acris.yaml")));
    assert.ok(existsSync(join(dir, "tsconfig.json")));
    assert.ok(!existsSync(join(workspace, "tsconfig.json")));
    assert.ok(existsSync(join(workspace, ".acris/agent-package/acrisai-agent.tgz")));
    assert.ok(existsSync(join(dir, "node_modules/@acrisai/agent/dist/index.js")));

    const agents = await svc.list();
    assert.deepEqual(
      agents.map((a) => a.name),
      ["hello"],
    );
    assert.ok(agents[0]!.port >= 8100);
    assert.deepEqual(agents[0]!.missingEnv, ["ANTHROPIC_API_KEY"]);
  });

  test("the version hash ignores the version number and dotfiles but not code", async () => {
    const dir = join(workspace, "hello");
    const before = await contentHash(dir);
    setAgentVersion(dir, "0.9.0");
    writeFileSync(join(dir, ".env"), "ANTHROPIC_API_KEY=changed\n");
    assert.equal(await contentHash(dir), before);
    writeFileSync(join(dir, "agent.ts"), readFileSync(join(dir, "agent.ts"), "utf8") + "\n// changed\n");
    assert.notEqual(await contentHash(dir), before);
  });

  test("refuses a duplicate name", async () => {
    await assert.rejects(svc.create({ name: "hello", parent: mkdtempSync(join(tmpdir(), "acris-other-")) }), /already exists/);
  });

  test("unknown agents are a not-found error", async () => {
    await assert.rejects(svc.get("nope"), /not found/);
  });
});

describe("ports", () => {
  const agentDir = (name: string, acris: object = {}): LocalAgent => {
    const dir = join(workspace, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name, acris }));
    return { ...readAgentConfig(dir), dir };
  };
  const listen = async (port: number) => {
    const server = createServer().listen(port, "127.0.0.1");
    await once(server, "listening");
    return server;
  };
  const close = (server: Server) => new Promise((resolve) => server.close(resolve));

  test("an agent keeps its port, and moves when another program takes it", async () => {
    const agent = agentDir("porty");
    const first = await svc.port(agent);
    assert.equal(await svc.port(agent), first);
    // A running agent on this computer may hold the port already. It then blocks the port just as well.
    const blocker = (await isPortFree(first)) ? await listen(first) : undefined;
    try {
      const moved = await svc["freePort"](agent);
      assert.notEqual(moved, first);
      assert.equal(await svc.port(agent), moved);
    } finally {
      if (blocker) await close(blocker);
    }
  });

  test("a port from package.json wins, and a taken one is an error", async () => {
    const probe = await listen(0);
    const port = (probe.address() as { port: number }).port;
    await close(probe);
    const agent = agentDir("pinned", { port });
    assert.equal(await svc.port(agent), port);
    const blocker = await listen(port);
    try {
      await assert.rejects(svc["freePort"](agent), ConflictError);
    } finally {
      await close(blocker);
    }
  });

  test("an invalid port is refused", () => {
    const dir = mkdtempSync(join(tmpdir(), "acris-port-"));
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "bad", acris: { port: "8200" } }));
    assert.throws(() => readAgentConfig(dir), /Invalid "acris.port"/);
    rmSync(dir, { recursive: true });
  });
});

describe("status", () => {
  test("finds the agents, and no server", async () => {
    const infra = await inspectInfra(svc);
    assert.equal(infra.home, home);
    assert.deepEqual(
      infra.environments.map((e) => e.name),
      ["local"],
    );
    assert.ok(infra.agents.some((a) => a.name === "hello"));
    assert.equal(infra.server.configured, false);
  });
});

describe("agent folders", () => {
  const makeAgent = (parent: string, name: string) => {
    mkdirSync(join(parent, name), { recursive: true });
    writeFileSync(join(parent, name, "package.json"), JSON.stringify({ name, acris: {} }));
  };

  test("add takes one agent folder or a folder of agents, and skips known ones", async () => {
    const repo = mkdtempSync(join(tmpdir(), "acris-repo-"));
    makeAgent(repo, "repo-a");
    makeAgent(repo, "repo-b");
    assert.deepEqual(
      (await svc.add(join(repo, "repo-a"))).map((a) => a.name),
      ["repo-a"],
    );
    assert.deepEqual(
      (await svc.add(repo)).map((a) => a.name),
      ["repo-b"],
    );
    assert.deepEqual(await svc.add(repo), []);
    rmSync(repo, { recursive: true });
  });

  test("a second folder with a known name is refused", async () => {
    const other = mkdtempSync(join(tmpdir(), "acris-dup-"));
    makeAgent(other, "hello");
    await assert.rejects(svc.add(join(other, "hello")), /already exists/);
    rmSync(other, { recursive: true });
  });

  test("remove forgets the folder and keeps its files", async () => {
    makeAgent(workspace, "gone");
    await svc.add(join(workspace, "gone"));
    await svc.remove("gone");
    assert.ok(!(await svc.list()).some((a) => a.name === "gone"));
    assert.ok(existsSync(join(workspace, "gone/package.json")));
  });
});

describe("server", () => {
  test("without a server, agents get no trace env", () => {
    assert.equal(serverConnection(workspace), null);
    assert.deepEqual(traceEnv(null), {});
  });

  test("server.url is written to acris.yaml and the comments stay", () => {
    setServerUrl(workspace, "http://127.0.0.1:4100/");
    const text = readFileSync(join(workspace, "acris.yaml"), "utf8");
    assert.match(text, /# Only sqlite is supported today/);
    assert.equal(readConfig(workspace).server?.url, "http://127.0.0.1:4100/");
    assert.deepEqual(serverConnection(workspace), { url: "http://127.0.0.1:4100", token: null });
    setServerUrl(workspace, null);
    assert.equal(readConfig(workspace).server, null);
  });

  test("a project's acris.yaml wins over the user's, and the user's is the fallback", () => {
    setServerUrl(home, "http://user.example.com");
    assert.equal(serverConnection(workspace)?.url, "http://user.example.com");
    setServerUrl(workspace, "http://team.example.com");
    assert.equal(serverConnection(join(workspace, "hello"))?.url, "http://team.example.com");
    setServerUrl(workspace, null);
    setServerUrl(home, null);
  });

  test("a local server is reached through host.docker.internal, with the token", () => {
    const env = traceEnv({ url: "http://localhost:4100", token: "s3cret" });
    assert.equal(env.OTEL_EXPORTER_OTLP_ENDPOINT, "http://host.docker.internal:4100");
    assert.equal(env.OTEL_EXPORTER_OTLP_HEADERS, "authorization=Bearer%20s3cret");
  });

  test("a URL that is not http is refused", () => {
    assert.throws(() => setServerUrl(workspace, "acris.example.com"), /must be an http or https URL/);
  });
});
