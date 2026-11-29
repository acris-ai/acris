import { serve } from "@hono/node-server";
import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { Hono } from "hono";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { AcrisAgent, connectMcp, createApp } from "../src/index.ts";

const usage = {
  inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 3, text: 3, reasoning: 0 },
};

/** Calls the MCP tool on the first step and answers on the second. */
function toolCallingModel() {
  let step = 0;
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "mock-1",
    doStream: async () => ({
      stream:
        step++ === 0
          ? simulateReadableStream({
              chunks: [
                { type: "tool-call", toolCallId: "c1", toolName: "tickets_get_ticket", input: "{}" },
                { type: "finish", usage, finishReason: { unified: "tool-calls", raw: "tool_use" } },
              ],
            })
          : simulateReadableStream({
              chunks: [
                { type: "text-start", id: "t1" },
                { type: "text-delta", id: "t1", delta: "Done" },
                { type: "text-end", id: "t1" },
                { type: "finish", usage, finishReason: { unified: "stop", raw: "stop" } },
              ],
            }),
    }),
  });
}

/** Authorization headers of the tool calls that reached the MCP server. */
const toolCalls: (string | undefined)[] = [];
let mcpServer: ReturnType<typeof serve>;
let mcpUrl: string;

before(async () => {
  const mcp = new Hono();
  mcp.post("/mcp", async (c) => {
    const message = await c.req.json();
    if (message.id === undefined) return c.body(null, 202);
    if (message.method === "tools/call") toolCalls.push(c.req.header("authorization"));
    const result =
      message.method === "initialize"
        ? { protocolVersion: message.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "tickets", version: "1" } }
        : message.method === "tools/list"
          ? { tools: [{ name: "get_ticket", description: "Reads a ticket.", inputSchema: { type: "object", properties: {} } }] }
          : { content: [{ type: "text", text: "ticket 1" }] };
    return c.json({ jsonrpc: "2.0", id: message.id, result });
  });
  mcp.all("/mcp", (c) => c.body(null, 405));
  const port = await new Promise<number>((ready) => {
    mcpServer = serve({ fetch: mcp.fetch, port: 0, hostname: "127.0.0.1" }, (info) => ready(info.port));
  });
  mcpUrl = `http://127.0.0.1:${port}/mcp`;
});

after(() => mcpServer.close());

describe("MCP tools", () => {
  test("fails with the server name when a server does not answer", async () => {
    const agent = new AcrisAgent({
      name: "support",
      model: toolCallingModel(),
      mcp: { tickets: { type: "http", url: "http://127.0.0.1:1/mcp" } },
    });
    await assert.rejects(connectMcp(agent), /MCP server "tickets" failed/);
  });

  test("adds the server's tools under the server name and calls them with the given headers", async () => {
    const transport = { type: "http" as const, url: mcpUrl, headers: { authorization: "Bearer key" } };
    const agent = new AcrisAgent({ name: "support", model: toolCallingModel(), mcp: { tickets: transport } });
    const app = createApp(agent);
    const clients = await connectMcp(agent);
    try {
      const { tools } = (await (await app.request("/v1/tools")).json()) as any;
      assert.deepEqual(
        tools.map((t: any) => t.name),
        ["tickets_get_ticket"],
      );

      const messages = [{ id: "m1", role: "user", parts: [{ type: "text", text: "Read ticket 1" }] }];
      const res = await app.request("/v1/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages }),
      });
      const body = await res.text();
      assert.ok(body.includes("Done"), body);
      assert.deepEqual(toolCalls, ["Bearer key"]);
    } finally {
      await Promise.all(clients.map((client) => client.close()));
    }
  });
});
