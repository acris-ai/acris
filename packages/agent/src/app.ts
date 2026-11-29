// The acris.agent/v1 HTTP contract that every agent serves. The CLI, the desktop app and any other client
// call an agent only through these routes.
import { httpInstrumentationMiddleware } from "@hono/otel";
import { SpanStatusCode, trace } from "@opentelemetry/api";
import { asSchema, createAgentUIStreamResponse, type ToolSet, type UIMessage } from "ai";
import { Hono, type MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
import { randomUUID, timingSafeEqual } from "node:crypto";
import type { AcrisAgent } from "./agent.ts";
import { activeTraceId } from "./telemetry.ts";

export const CONTRACT_VERSION = "acris.agent/v1";

export type AppOptions = {
  version?: string;
  gitSha?: string;
  /** When set, every /v1 route requires `Authorization: Bearer <apiKey>`. */
  apiKey?: string;
  /** Allowed browser origins. Defaults to localhost origins and the packaged desktop app. */
  corsOrigins?: string[];
};

export type ToolInfo = { name: string; description: string; inputSchema: unknown };

export type Manifest = {
  contract: string;
  name: string;
  description: string;
  version: string;
  gitSha: string | null;
  runtime: "ts";
  model: { provider: string; id: string };
  tools: ToolInfo[];
};

const tracer = trace.getTracer("@acrisai/agent");

export function createApp(acris: AcrisAgent, options: AppOptions = {}): Hono {
  const version = options.version ?? "dev";
  const app = new Hono();
  // Only chats and tool calls get an HTTP server span, so health checks do not fill the trace store.
  const traced = httpInstrumentationMiddleware();

  app.use("*", cors({ origin: allowOrigin(options.corsOrigins) }));
  app.onError((error, c) => c.json({ error: errorMessage(error) }, 500));
  app.get("/health", (c) => c.json({ status: "ok" }));
  app.use("/v1/*", bearerAuth(options.apiKey));

  app.get("/v1/agent", async (c) =>
    c.json({
      contract: CONTRACT_VERSION,
      name: acris.name,
      description: acris.description,
      version,
      gitSha: options.gitSha ?? null,
      runtime: "ts",
      model: acris.model,
      tools: await describeTools(acris.tools),
    } satisfies Manifest),
  );

  app.get("/v1/tools", async (c) => c.json({ tools: await describeTools(acris.tools) }));

  app.post("/v1/tools/:name", traced, async (c) => {
    const name = c.req.param("name");
    const tool = Object.hasOwn(acris.tools, name) ? acris.tools[name] : undefined;
    if (!tool?.execute) return c.json({ error: `Tool "${name}" not found.` }, 404);

    const raw = await c.req.json().catch(() => undefined);
    const schema = asSchema(tool.inputSchema);
    const parsed = schema.validate ? await schema.validate(raw ?? {}) : { success: true as const, value: raw };
    if (!parsed.success) return c.json({ error: "Invalid input.", details: String(parsed.error) }, 400);

    // The AI SDK traces tools only inside a model call, so a direct call gets the same span by hand.
    return tracer.startActiveSpan(`execute_tool ${name}`, async (span) => {
      const toolCallId = randomUUID();
      span.setAttributes({
        "gen_ai.operation.name": "execute_tool",
        "gen_ai.tool.name": name,
        "gen_ai.tool.call.id": toolCallId,
        "gen_ai.tool.call.arguments": JSON.stringify(parsed.value),
        "gen_ai.agent.name": acris.name,
      });
      const traceId = activeTraceId();
      try {
        const output = await lastValue(tool.execute!(parsed.value, { toolCallId, messages: [], context: {} }));
        span.setAttribute("gen_ai.tool.call.result", JSON.stringify(output) ?? "null");
        return c.json({ output, traceId });
      } catch (error) {
        span.recordException(error as Error);
        span.setStatus({ code: SpanStatusCode.ERROR, message: errorMessage(error) });
        return c.json({ error: errorMessage(error), traceId }, 500);
      } finally {
        span.end();
      }
    });
  });

  app.post("/v1/chat", traced, async (c) => {
    const body = await c.req.json().catch(() => undefined);
    const messages = (body as { messages?: UIMessage[] } | undefined)?.messages;
    if (!Array.isArray(messages)) return c.json({ error: "Body must be { messages: UIMessage[] }." }, 400);

    // The HTTP span exists before the first chunk, so the reply can carry its trace id.
    const traceId = activeTraceId();
    return createAgentUIStreamResponse({
      agent: acris.toolLoop,
      uiMessages: messages,
      abortSignal: c.req.raw.signal,
      keepAliveMs: 15_000,
      messageMetadata: ({ part }) => (part.type === "start" ? { traceId, agent: acris.name, version } : undefined),
      onError: errorMessage,
    });
  });

  return app;
}

async function describeTools(tools: ToolSet): Promise<ToolInfo[]> {
  return Promise.all(
    Object.entries(tools).map(async ([name, tool]) => ({
      name,
      // A description can be a function of the per-call context; the API has none, so it gets {}.
      description: typeof tool.description === "function" ? tool.description({ context: {} }) : (tool.description ?? ""),
      inputSchema: await asSchema(tool.inputSchema).jsonSchema,
    })),
  );
}

function bearerAuth(apiKey: string | undefined): MiddlewareHandler {
  return async (c, next) => {
    if (!apiKey) return next();
    const given = c.req.header("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    const a = Buffer.from(given);
    const b = Buffer.from(apiKey);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return c.json({ error: "Unauthorized." }, 401);
    return next();
  };
}

function allowOrigin(allowed: string[] | undefined) {
  return (origin: string) => {
    if (allowed?.length) return allowed.includes(origin) || allowed.includes("*") ? origin : null;
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return origin;
    // The packaged Electron app loads from file://, which browsers send as Origin "null".
    return origin === "null" ? origin : null;
  };
}

async function lastValue<T>(result: AsyncIterable<T> | PromiseLike<T> | T): Promise<T | undefined> {
  if (result && typeof result === "object" && Symbol.asyncIterator in result) {
    let last: T | undefined;
    for await (const value of result as AsyncIterable<T>) last = value;
    return last;
  }
  return await result;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
