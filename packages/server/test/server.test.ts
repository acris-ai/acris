import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { createApi, openTraceStore } from "../src/index.ts";

const dir = mkdtempSync(join(tmpdir(), "acris-test-"));
const store = openTraceStore({ driver: "sqlite", path: join(dir, "server.db") });
const api = createApi({ traces: store });
after(async () => {
  await store.close();
  rmSync(dir, { recursive: true, force: true });
});

const call = (method: string, path: string) => api.request(path, { method });

const hex = (n: number, len: number) => n.toString(16).padStart(len, "0");
const attr = (key: string, value: string | number) => ({
  key,
  value: typeof value === "number" ? { intValue: String(value) } : { stringValue: value },
});

const message = (role: string, content: string) => ({ role, parts: [{ type: "text", content }] });

function otlpPayload(traceId: string) {
  const span = (id: number, parent: number | null, name: string, attributes: ReturnType<typeof attr>[]) => ({
    traceId,
    spanId: hex(id, 16),
    parentSpanId: parent ? hex(parent, 16) : undefined,
    name,
    kind: 1,
    startTimeUnixNano: String(1_700_000_000_000_000_000 + id * 1_000_000),
    endTimeUnixNano: String(1_700_000_000_000_000_000 + id * 1_000_000 + 500_000),
    attributes,
    status: { code: 0 },
  });
  return {
    resourceSpans: [
      {
        resource: { attributes: [attr("service.name", "hello"), attr("service.version", "0.1.0-abc1234")] },
        scopeSpans: [
          {
            spans: [
              span(1, null, "POST /v1/chat", [attr("http.route", "/v1/chat")]),
              span(2, 1, "invoke_agent hello", [
                attr("gen_ai.operation.name", "invoke_agent"),
                attr("gen_ai.usage.input_tokens", 20),
                attr(
                  "gen_ai.input.messages",
                  JSON.stringify([message("user", "Earlier"), message("assistant", "Sure"), message("user", "Hi")]),
                ),
                attr("gen_ai.output.messages", JSON.stringify([message("assistant", "Hello")])),
              ]),
              span(3, 2, "chat claude", [
                attr("gen_ai.operation.name", "chat"),
                attr("gen_ai.request.model", "claude-sonnet-5-5"),
                attr("gen_ai.usage.input_tokens", 12),
                attr("gen_ai.usage.output_tokens", 4),
              ]),
              span(4, 2, "chat claude", [
                attr("gen_ai.operation.name", "chat"),
                attr("gen_ai.usage.input_tokens", 8),
                attr("gen_ai.usage.output_tokens", 6),
              ]),
            ],
          },
        ],
      },
    ],
  };
}

describe("traces", () => {
  const traceId = hex(42, 32);

  test("OTLP JSON goes in and comes back as a trace", async () => {
    const res = await api.request("/v1/traces", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(otlpPayload(traceId)),
    });
    assert.equal(res.status, 200);

    const { traces } = (await (await call("GET", "/api/traces")).json()) as any;
    assert.equal(traces.length, 1);
    // The name, input and output come from invoke_agent, not the HTTP root span.
    // Tokens add up only the model-call spans, not invoke_agent.
    assert.deepEqual(
      { ...traces[0], start_ns: undefined, end_ns: undefined },
      {
        trace_id: traceId,
        name: "invoke_agent hello",
        operation: "invoke_agent",
        agent: "hello",
        version: "0.1.0-abc1234",
        input: "Hi",
        output: "Hello",
        start_ns: undefined,
        end_ns: undefined,
        span_count: 4,
        input_tokens: 20,
        output_tokens: 10,
        error: 0,
      },
    );
    // The trace ends when its last span ends, not when the root does.
    assert.equal(traces[0].end_ns, 1_700_000_000_000_000_000 + 4 * 1_000_000 + 500_000);

    const detail = (await (await call("GET", `/api/traces/${traceId}`)).json()) as any;
    assert.deepEqual(
      detail.spans.map((s: any) => s.name),
      ["POST /v1/chat", "invoke_agent hello", "chat claude", "chat claude"],
    );
    assert.equal(detail.spans[2].model, "claude-sonnet-5-5");
    assert.equal(detail.spans[2].attributes["gen_ai.usage.input_tokens"], 12);
  });

  test("base64 ids are converted to hex", async () => {
    const b64 = Buffer.from(hex(7, 32), "hex").toString("base64");
    const payload = otlpPayload(b64);
    await api.request("/v1/traces", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    assert.equal((await call("GET", `/api/traces/${hex(7, 32)}`)).status, 200);
  });

  test("protobuf is refused with a clear message", async () => {
    const res = await api.request("/v1/traces", { method: "POST", headers: { "content-type": "application/x-protobuf" } });
    assert.equal(res.status, 415);
  });

  test("filter by agent", async () => {
    const { traces } = (await (await call("GET", "/api/traces?agent=nobody")).json()) as any;
    assert.equal(traces.length, 0);
  });
});

describe("token", () => {
  const guarded = createApi({ traces: store, token: "s3cret" });

  test("without the token, traces are refused", async () => {
    const res = await guarded.request("/api/traces");
    assert.equal(res.status, 401);
    // The version comes back even then, so a client can tell it reached an Acris server.
    assert.ok(res.headers.get("x-acris-version"));
  });

  test("with the token, traces are served", async () => {
    const res = await guarded.request("/api/traces", { headers: { authorization: "Bearer s3cret" } });
    assert.equal(res.status, 200);
  });

  test("health needs no token", async () => {
    assert.equal((await guarded.request("/api/health")).status, 200);
  });
});
