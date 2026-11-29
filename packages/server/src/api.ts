// The server's HTTP routes. Agents send spans to /v1/traces, and the CLI and the desktop app read traces from /api.
import { Hono } from "hono";
import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseOtlp, type ExportTraceServiceRequest } from "./otlp.ts";
import type { TraceStore } from "./trace-store.ts";

// package.json sits one level above both src/ and dist/.
export const SERVER_VERSION: string = JSON.parse(readFileSync(join(import.meta.dirname, "../package.json"), "utf8")).version;

/** The server's API: agents send traces in, and the CLI and the desktop app read them. */
export function createApi(opts: { traces: TraceStore; token?: string }): Hono {
  const app = new Hono();
  const { traces } = opts;

  // Every response carries the version, so a client learns it from the same call that checks the token.
  app.use("*", async (c, next) => {
    await next();
    c.header("x-acris-version", SERVER_VERSION);
  });
  // With a token, every route except health needs it. A server that a team shares over a network has one.
  app.use("*", async (c, next) => {
    if (!opts.token || c.req.path === "/api/health") return next();
    if (!sameToken(c.req.header("authorization") ?? "", `Bearer ${opts.token}`)) {
      return c.json({ error: "The token is missing or wrong." }, 401);
    }
    return next();
  });

  app.get("/api/health", (c) => c.json({ ok: true, version: SERVER_VERSION }));

  app.post("/v1/traces", async (c) => {
    if (!c.req.header("content-type")?.includes("json")) {
      return c.json({ error: "Only OTLP/HTTP JSON is supported. Set OTEL_EXPORTER_OTLP_PROTOCOL=http/json." }, 415);
    }
    await traces.insertSpans(parseOtlp(await c.req.json<ExportTraceServiceRequest>()));
    return c.json({ partialSuccess: {} });
  });

  app.get("/api/traces", async (c) =>
    c.json({ traces: await traces.traces({ agent: c.req.query("agent") || undefined, limit: Number(c.req.query("limit") ?? 50) }) }),
  );

  app.get("/api/traces/:id", async (c) => {
    const spans = await traces.trace(c.req.param("id"));
    if (!spans.length) return c.json({ error: "Trace not found." }, 404);
    return c.json({
      traceId: c.req.param("id"),
      spans: spans.map((s) => ({ ...s, attributes: JSON.parse(s.attributes), events: JSON.parse(s.events) })),
    });
  });

  return app;
}

/** Compares hashes, so the time taken does not reveal how much of the token matched. */
function sameToken(given: string, expected: string): boolean {
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(given), hash(expected));
}
