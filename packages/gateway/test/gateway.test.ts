// These tests use only the gateway's HTTP API, so they describe what any implementation must do.
import { createMCPClient } from "@ai-sdk/mcp";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { stringify } from "yaml";
import { createGateway, decide, hashToken, issueAgentToken, type Gateway, type Rule } from "../src/index.ts";

const TOOLS = ["get_ticket", "close_ticket", "refund", "delete_ticket"];
const AGENT_TOKEN = "agent-secret";
const ADMIN_TOKEN = "admin-secret";

const dir = mkdtempSync(join(tmpdir(), "acris-gateway-"));
const configPath = join(dir, "gateway.yaml");
let gateway: Gateway;
let url: string;
const servers: ReturnType<typeof serve>[] = [];

/** Authorization headers of the tool calls that reached the upstream server. */
const upstreamAuth: (string | null)[] = [];

function listen(fetch: Hono["fetch"]): Promise<string> {
  return new Promise((ready) => {
    servers.push(serve({ fetch, port: 0, hostname: "127.0.0.1" }, (info) => ready(`http://127.0.0.1:${info.port}`)));
  });
}

before(async () => {
  const mcp = new Hono();
  mcp.post("/mcp", async (c) => {
    const message = await c.req.json();
    if (message.id === undefined) return c.body(null, 202);
    if (message.method === "tools/call") upstreamAuth.push(c.req.header("authorization") ?? null);
    const result =
      message.method === "initialize"
        ? { protocolVersion: message.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "tickets", version: "1" } }
        : message.method === "tools/list"
          ? { tools: TOOLS.map((name) => ({ name, description: name, inputSchema: { type: "object", properties: {} } })) }
          : { content: [{ type: "text", text: `${message.params.name} done` }] };
    return c.json({ jsonrpc: "2.0", id: message.id, result });
  });
  mcp.all("/mcp", (c) => c.body(null, 405));
  const upstream = await listen(mcp.fetch);

  const rules: Rule[] = [
    { agent: "support", server: "tickets", tools: ["get_*"], effect: "allow" },
    { agent: "support", user: "*@example.com", server: "tickets", tools: ["close_ticket"], effect: "allow" },
    { agent: "support", server: "tickets", tools: ["refund"], effect: "approve" },
  ];
  writeFileSync(
    configPath,
    stringify({
      database: { driver: "sqlite", path: "gateway.db" },
      admin: { token_sha256: hashToken(ADMIN_TOKEN) },
      agents: { support: { token_sha256: hashToken(AGENT_TOKEN) } },
      servers: { tickets: { url: `${upstream}/mcp`, headers: { authorization: "Bearer ${TICKETS_KEY}" } } },
      rules,
    }),
  );
  writeFileSync(join(dir, ".env"), "TICKETS_KEY=upstream-secret\n");
  gateway = createGateway({ configPath, approvalTimeoutMs: 800 });
  url = await listen(gateway.fetch);
});

after(async () => {
  for (const server of servers) server.close();
  await gateway.close();
  rmSync(dir, { recursive: true, force: true });
});

/** Tools of the tickets server as seen through the gateway by one agent token, optionally acting for a user. */
async function toolsFor(token: string, user?: string) {
  const headers: Record<string, string> = { authorization: `Bearer ${token}`, ...(user ? { "x-acris-user": user } : {}) };
  const client = await createMCPClient({ transport: { type: "http", url: `${url}/mcp/tickets`, headers } });
  const tools = await client.tools();
  const run = (name: string) => tools[name]!.execute!({}, { toolCallId: "t1", messages: [], context: {} }) as Promise<any>;
  return { names: Object.keys(tools), run };
}

async function admin(method: string, path: string, body?: unknown, token = ADMIN_TOKEN) {
  return fetch(url + path, {
    method,
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const lastAudit = async () => ((await (await admin("GET", "/audit?limit=1")).json()) as any).audit[0];

describe("policy", () => {
  const call = { agent: "a", user: null, server: "s", tool: "t" };

  test("denies a call that no rule matches", () => {
    assert.equal(decide([], call).effect, "deny");
    assert.equal(decide([{ agent: "other", effect: "allow" }], call).effect, "deny");
  });

  test("deny wins over approve, and approve wins over allow", () => {
    const allow: Rule = { effect: "allow" };
    const approve: Rule = { tools: ["t"], effect: "approve" };
    assert.equal(decide([allow], call).effect, "allow");
    assert.equal(decide([allow, approve], call).effect, "approve");
    assert.equal(decide([allow, approve, { server: "s", effect: "deny" }], call).effect, "deny");
  });
});

describe("MCP proxy", () => {
  test("rejects a missing or unknown agent token", async () => {
    const res = await fetch(`${url}/mcp/tickets`, { method: "POST", body: "{}" });
    assert.equal(res.status, 401);
    await assert.rejects(toolsFor("wrong-token"));
  });

  test("hides the tools that no rule allows", async () => {
    const { names } = await toolsFor(AGENT_TOKEN);
    assert.deepEqual(names.sort(), ["close_ticket", "get_ticket", "refund"]);
  });

  test("forwards an allowed call with the upstream key, not the agent's token", async () => {
    const { run } = await toolsFor(AGENT_TOKEN);
    const result = await run("get_ticket");
    assert.equal(result.content[0].text, "get_ticket done");
    assert.equal(upstreamAuth.at(-1), "Bearer upstream-secret");
    const row = await lastAudit();
    assert.deepEqual([row.agent, row.user, row.server, row.tool, row.decision], ["support", null, "tickets", "get_ticket", "allow"]);
  });

  test("applies a user rule only when the agent acts for that user", async () => {
    const asAgent = await toolsFor(AGENT_TOKEN);
    assert.equal((await asAgent.run("close_ticket")).isError, true);
    assert.equal((await lastAudit()).decision, "deny");

    const asAlice = await toolsFor(AGENT_TOKEN, "alice@example.com");
    assert.equal((await asAlice.run("close_ticket")).content[0].text, "close_ticket done");
    assert.equal((await lastAudit()).user, "alice@example.com");

    const asOutsider = await toolsFor(AGENT_TOKEN, "mallory@other.org");
    assert.equal((await asOutsider.run("close_ticket")).isError, true);
  });

  test("accepts a token added to the config without a restart", async () => {
    const token = issueAgentToken(configPath, "billing");
    const res = await fetch(`${url}/mcp/tickets`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    assert.equal(res.status, 200);
    // No rule names billing, so it sees no tools.
    assert.deepEqual(((await res.json()) as any).result.tools, []);
  });
});

describe("approvals", () => {
  test("holds a call until a person approves it", async () => {
    const { run } = await toolsFor(AGENT_TOKEN);
    const pending = run("refund");
    let waiting: any[] = [];
    while (!waiting.length) {
      await sleep(20);
      waiting = ((await (await admin("GET", "/audit?decision=pending")).json()) as any).audit;
    }
    const res = await admin("POST", `/approvals/${waiting[0].id}`, { decision: "approved", by: "ops" });
    assert.equal(res.status, 200);
    assert.equal((await pending).content[0].text, "refund done");
    const row = await lastAudit();
    assert.deepEqual([row.decision, row.decided_by], ["approved", "ops"]);
  });

  test("refuses a call that nobody approves in time", async () => {
    const { run } = await toolsFor(AGENT_TOKEN);
    const calls = upstreamAuth.length;
    assert.equal((await run("refund")).isError, true);
    assert.equal((await lastAudit()).decision, "expired");
    assert.equal(upstreamAuth.length, calls);
  });
});

describe("admin API", () => {
  test("needs the admin token, not an agent token", async () => {
    assert.equal((await admin("GET", "/audit", undefined, AGENT_TOKEN)).status, 401);
    assert.equal((await fetch(`${url}/audit`)).status, 401);
  });

  test("lists the config without header values", async () => {
    const config = (await (await admin("GET", "/config")).json()) as any;
    assert.deepEqual(config.servers[0].headers, ["authorization"]);
    assert.ok(config.agents.includes("support"));
    assert.ok(!JSON.stringify(config).includes("TICKETS_KEY"));
  });

  test("answers health checks without a token", async () => {
    assert.equal((await fetch(`${url}/health`)).status, 200);
  });
});
