/**
 * The app's own API. The main process serves it on the acris:// scheme, so the app needs no server.
 * Agent work goes through the CLI's AgentService, so the app and the acris command behave the same.
 * Traces come from the team's Acris server, when the user's acris.yaml names one.
 */
import {
  ConflictError,
  dockerAvailable,
  DockerUnavailableError,
  inspectInfra,
  NotFoundError,
  readConfig,
  serverConnection,
  serverFetch,
  setServerUrl,
  type AgentService,
  type ScaffoldInput,
} from "@acrisai/cli";
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";

export function createLocalApi(opts: { service: AgentService; agentsFolder: () => string; version: string }): Hono {
  const app = new Hono();
  const svc = opts.service;

  // Only this app's windows can load acris:// URLs, so any origin among them may call it.
  app.use("*", cors({ origin: "*", allowHeaders: ["content-type"] }));

  app.onError((error, c) => {
    const status =
      error instanceof NotFoundError ? 404 : error instanceof ConflictError ? 409 : error instanceof DockerUnavailableError ? 503 : 500;
    return c.json({ error: error.message }, status);
  });

  // --- the app ------------------------------------------------------------------

  app.get("/api/health", async (c) => c.json({ ok: true, version: opts.version, home: svc.home, docker: await dockerAvailable() }));

  // Everything the command center shows, in one call.
  app.get("/api/infra", async (c) => c.json(await inspectInfra(svc)));

  // --- agents -----------------------------------------------------------------

  app.post("/api/agents", async (c) => {
    const body = await c.req.json<ScaffoldInput>();
    return ndjson(c, (log) => svc.create({ ...body, parent: opts.agentsFolder() }, log));
  });

  // Adds an existing agent folder, or every agent in a folder of agents.
  app.post("/api/agents/add", async (c) => {
    const { path } = await c.req.json<{ path: string }>();
    return c.json(await svc.add(path));
  });

  app.post("/api/agents/:name/build", async (c) => {
    const body = await optionalJson<{ bump?: "major" | "minor" | "patch" | "auto" }>(c);
    return ndjson(c, (log) => svc.build(c.req.param("name"), { bump: body.bump }, log));
  });

  app.post("/api/agents/:name/watch", (c) => ndjson(c, (log) => svc.watch(c.req.param("name"), log)));

  app.post("/api/agents/:name/start", async (c) => {
    const body = await optionalJson<{ version?: string }>(c);
    return ndjson(c, (log) => svc.start(c.req.param("name"), { version: body.version }, log));
  });

  app.post("/api/agents/:name/stop", async (c) => {
    await svc.stop(c.req.param("name"));
    return c.json({ ok: true });
  });

  app.post("/api/agents/:name/rollback", async (c) => {
    const body = await optionalJson<{ to?: string }>(c);
    return c.json(await svc.rollback(c.req.param("name"), { to: body.to }));
  });

  app.get("/api/agents/:name/versions", async (c) => c.json(await svc.history(c.req.param("name"))));

  app.get("/api/agents/:name/logs", async (c) => {
    const opts = { follow: c.req.query("follow") === "1", tail: Number(c.req.query("tail") ?? 200) };
    return new Response(await svc.logs(c.req.param("name"), opts), {
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-cache" },
    });
  });

  // --- calls to the agent container ---------------------------------------------
  // The agent's API key is added here, so the window never holds it.

  app.post("/api/agents/:name/chat", (c) => proxy(c, "/v1/chat"));
  app.get("/api/agents/:name/tools", (c) => proxy(c, "/v1/tools"));
  app.post("/api/agents/:name/tools/:tool", (c) => proxy(c, `/v1/tools/${encodeURIComponent(c.req.param("tool"))}`));

  async function proxy(c: Context, path: string): Promise<Response> {
    const name = c.req.param("name")!;
    const { url, headers } = await svc.target(name);
    let upstream: Response;
    try {
      upstream = await fetch(url + path, {
        method: c.req.method,
        headers: { ...headers, "content-type": "application/json" },
        body: c.req.method === "GET" ? undefined : await c.req.arrayBuffer(),
        signal: c.req.raw.signal,
      });
    } catch {
      return c.json({ error: `"${name}" is not running. Build and run it first.` }, 502);
    }
    return passThrough(upstream, ["content-type", "cache-control", "x-vercel-ai-ui-message-stream"]);
  }

  // --- the team's Acris server ----------------------------------------------------

  // The app uses the user's own acris.yaml in ~/.acris. A project's acris.yaml applies to the agents below it.
  app.get("/api/server", (c) => c.json({ url: readConfig(svc.home).server?.url ?? null, fromEnv: !!process.env.ACRIS_SERVER_URL }));

  app.put("/api/server", async (c) => {
    const { url } = await c.req.json<{ url: string | null }>();
    try {
      setServerUrl(svc.home, url?.trim() || null);
    } catch (error) {
      return c.json({ error: (error as Error).message }, 400);
    }
    return c.json({ ok: true });
  });

  // Traces live on the server. The window asks here, so the token stays in this process.
  app.get("/api/traces", (c) => fromServer(c, `/api/traces?${new URL(c.req.url).searchParams}`));
  app.get("/api/traces/:id", (c) => fromServer(c, `/api/traces/${encodeURIComponent(c.req.param("id"))}`));

  async function fromServer(c: Context, path: string): Promise<Response> {
    const server = serverConnection(svc.home);
    if (!server)
      return c.json(
        { error: "It keeps the traces that agents send, for the whole team. Agents build and run without it.", code: "no-server" },
        409,
      );
    let upstream: Response;
    try {
      upstream = await serverFetch(server, path, { signal: AbortSignal.timeout(5000) });
    } catch {
      return c.json({ error: `Nothing answers at ${server.url}. Check the URL, or start the server.`, code: "server-down" }, 502);
    }
    if (upstream.status === 401)
      return c.json({ error: "Ask your team for the server's token, then save it in Settings.", code: "server-token" }, 502);
    return passThrough(upstream, ["content-type"]);
  }

  return app;
}

/** The request's JSON body. A missing or invalid body reads as no options. */
function optionalJson<T extends object>(c: Context): Promise<Partial<T>> {
  return c.req.json<Partial<T>>().catch(() => ({}));
}

function passThrough(upstream: Response, keep: string[]): Response {
  const headers = new Headers();
  for (const h of keep) {
    const v = upstream.headers.get(h);
    if (v) headers.set(h, v);
  }
  return new Response(upstream.body, { status: upstream.status, headers });
}

/** Streams progress lines as NDJSON: `{type:"log",line}`… then `{type:"done",result}` or `{type:"error",error}`. */
function ndjson<T>(c: Context, work: (log: (line: string) => void) => Promise<T>): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: unknown) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      try {
        const result = await work((line) => send({ type: "log", line }));
        send({ type: "done", result });
      } catch (error) {
        send({ type: "error", error: error instanceof Error ? error.message : String(error) });
      }
      controller.close();
    },
  });
  return c.body(stream, 200, { "content-type": "application/x-ndjson", "cache-control": "no-cache" });
}
