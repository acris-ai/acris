import { OpenTelemetry } from "@ai-sdk/otel";
import { context, trace } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { registerTelemetry, simulateReadableStream, tool } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import assert from "node:assert/strict";
import { before, describe, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { AcrisAgent, createApp } from "../src/index.ts";

const spans = new InMemorySpanExporter();

before(() => {
  const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter: spans })] });
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  trace.setGlobalTracerProvider(provider);
  registerTelemetry(new OpenTelemetry({ agentSpanName: "functionId" }));
});

const usage = {
  inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 3, text: 3, reasoning: 0 },
};

function mockModel() {
  return new MockLanguageModelV4({
    provider: "mock",
    modelId: "mock-1",
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "t1" },
          { type: "text-delta", id: "t1", delta: "Hello " },
          { type: "text-delta", id: "t1", delta: "there" },
          { type: "text-end", id: "t1" },
          { type: "finish", usage, finishReason: { unified: "stop", raw: "stop" } },
        ],
      }),
    }),
  });
}

const agent = new AcrisAgent({
  name: "test-agent",
  description: "A test agent.",
  model: mockModel(),
  tools: {
    add: tool({
      description: "Adds two numbers.",
      inputSchema: z.object({ a: z.number(), b: z.number() }),
      execute: async ({ a, b }) => a + b,
    }),
    fail: tool({
      description: "Always throws.",
      inputSchema: z.object({}),
      execute: async (): Promise<string> => {
        throw new Error("boom");
      },
    }),
  },
});

const app = createApp(agent, { version: "1.2.3-abc1234", gitSha: "abc1234" });
const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

describe("agent contract", () => {
  test("GET /health", async () => {
    const res = await app.request("/health");
    assert.deepEqual(await res.json(), { status: "ok" });
  });

  test("GET /v1/agent returns the manifest", async () => {
    const manifest: any = await (await app.request("/v1/agent")).json();
    assert.equal(manifest.contract, "acris.agent/v1");
    assert.equal(manifest.name, "test-agent");
    assert.equal(manifest.version, "1.2.3-abc1234");
    assert.equal(manifest.gitSha, "abc1234");
    assert.equal(manifest.runtime, "ts");
    assert.deepEqual(manifest.model, { provider: "mock", id: "mock-1" });
    assert.deepEqual(
      manifest.tools.map((t: { name: string }) => t.name),
      ["add", "fail"],
    );
  });

  test("GET /v1/tools returns JSON Schema inputs", async () => {
    const { tools }: any = await (await app.request("/v1/tools")).json();
    assert.equal(tools[0].inputSchema.type, "object");
    assert.deepEqual(tools[0].inputSchema.properties.a, { type: "number" });
  });

  test("POST /v1/tools/:name runs the tool and traces it", async () => {
    spans.reset();
    const res = await post("/v1/tools/add", { a: 2, b: 3 });
    const body: any = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.output, 5);
    const span = spans.getFinishedSpans().find((s) => s.name === "execute_tool add");
    assert.equal(span?.spanContext().traceId, body.traceId);
    assert.equal(span?.attributes["gen_ai.tool.call.result"], "5");
    // The HTTP server span from @hono/otel is the root of the same trace.
    const root = spans.getFinishedSpans().find((s) => s.name === "POST /v1/tools/:name");
    assert.equal(root?.spanContext().traceId, body.traceId);
  });

  test("POST /v1/tools/:name rejects invalid input", async () => {
    const res = await post("/v1/tools/add", { a: "two" });
    assert.equal(res.status, 400);
  });

  test("POST /v1/tools/:name returns 404 for unknown tools", async () => {
    assert.equal((await post("/v1/tools/nope", {})).status, 404);
    assert.equal((await post("/v1/tools/toString", {})).status, 404);
  });

  test("POST /v1/tools/:name returns 500 when the tool throws", async () => {
    const res = await post("/v1/tools/fail", {});
    assert.equal(res.status, 500);
    assert.equal(((await res.json()) as any).error, "boom");
  });

  test("POST /v1/chat streams the UI message stream with the trace id", async () => {
    spans.reset();
    const res = await post("/v1/chat", {
      messages: [{ id: "m1", role: "user", parts: [{ type: "text", text: "Hi" }] }],
    });
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.match(text, /"delta":"Hello "/);
    const start = text.split("\n").find((l) => l.includes('"type":"start"'))!;
    const traceId = JSON.parse(start.replace(/^data: /, "")).messageMetadata.traceId;
    assert.match(traceId, /^[0-9a-f]{32}$/);

    await sleep(10);
    const finished = spans.getFinishedSpans().filter((s) => s.spanContext().traceId === traceId);
    // The HTTP span is the root, and the AI SDK's own spans join its trace.
    assert.ok(finished.some((s) => s.name === "POST /v1/chat"));
    const invoke = finished.find((s) => s.name === "invoke_agent test-agent");
    assert.match(String(invoke?.attributes["gen_ai.output.messages"]), /Hello there/);
  });

  test("POST /v1/chat rejects a body without messages", async () => {
    assert.equal((await post("/v1/chat", {})).status, 400);
  });
});

describe("bearer auth", () => {
  const secured = createApp(agent, { apiKey: "secret" });

  test("health stays open", async () => {
    assert.equal((await secured.request("/health")).status, 200);
  });

  test("/v1 routes need the key", async () => {
    assert.equal((await secured.request("/v1/agent")).status, 401);
    assert.equal((await secured.request("/v1/agent", { headers: { authorization: "Bearer wrong!" } })).status, 401);
    assert.equal((await secured.request("/v1/agent", { headers: { authorization: "Bearer secret" } })).status, 200);
  });
});
