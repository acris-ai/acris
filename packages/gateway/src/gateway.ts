// The gateway's HTTP server. It checks each MCP tool call against the rules, records it in the audit log,
// and forwards allowed calls to the MCP server with the server's own credentials.
import { Hono, type Context } from "hono";
import { dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { packageVersion } from "./files.ts";
import { describeConfig, readConfig, readVariables, tokenMatches, type GatewayConfig, type McpServer } from "./config.ts";
import { canList, decide, type ToolCall } from "./policy.ts";
import { SqliteAuditStore, type AuditDecision, type AuditStore } from "./store.ts";

// package.json sits one level above both src/ and dist/.
export const GATEWAY_VERSION = packageVersion(join(import.meta.dirname, ".."));

export type GatewayOptions = {
  /** Path to gateway.yaml. */
  configPath: string;
  /** How long a call waits for a person to approve it. Tests shorten it. */
  approvalTimeoutMs?: number;
};

export type Gateway = { fetch: Hono["fetch"]; close: () => Promise<void> };

const APPROVAL_TIMEOUT_MS = 5 * 60_000;
const APPROVAL_POLL_MS = 250;
const MAX_AUDIT_INPUT = 4000;
const FORWARDED_REQUEST_HEADERS = ["content-type", "accept", "mcp-session-id", "mcp-protocol-version", "last-event-id"];
const FORWARDED_RESPONSE_HEADERS = ["content-type", "cache-control", "mcp-session-id"];

type RpcMessage = { jsonrpc: "2.0"; id?: string | number; method?: string; params?: { name?: string; arguments?: unknown } };

/**
 * The gateway's HTTP API. Every route except /health needs a bearer token:
 * an agent token for /mcp, and the admin token for /config, /audit and /approvals.
 */
export function createGateway(opts: GatewayOptions): Gateway {
  const configPath = resolve(opts.configPath);
  const { database } = readConfig(configPath);
  const store: AuditStore = new SqliteAuditStore(resolve(dirname(configPath), database.path));
  // Read on every request, so edits to gateway.yaml apply without a restart.
  const config = () => readConfig(configPath);

  const app = new Hono();
  app.onError((error, c) => c.json({ error: error.message }, 500));

  app.get("/health", (c) => c.json({ ok: true, version: GATEWAY_VERSION }));

  // --- MCP proxy ------------------------------------------------------------

  app.all("/mcp/:server", async (c) => {
    const current = config();
    const token = bearer(c);
    const agent = Object.entries(current.agents).find(([, a]) => tokenMatches(token, a.token_sha256))?.[0];
    if (!agent) return c.json({ error: "Missing or unknown agent token." }, 401);
    // Simple auth: the gateway trusts the agent to name the user it acts for.
    const caller = { agent, user: c.req.header("x-acris-user") || null };
    return proxy(c.req.raw, c.req.param("server"), caller, current);
  });

  async function proxy(req: Request, serverName: string, caller: Omit<ToolCall, "server" | "tool">, current: GatewayConfig) {
    const server = current.servers[serverName];
    if (!server) return Response.json({ error: `MCP server "${serverName}" is not in the gateway config.` }, { status: 404 });

    const body = req.method === "POST" ? await req.text() : undefined;
    const message = parseMessage(body);
    if (Array.isArray(message)) return Response.json({ error: "Batched MCP requests are not supported." }, { status: 400 });

    if (message?.method === "tools/call") {
      const call: ToolCall = { ...caller, server: serverName, tool: String(message.params?.name ?? "") };
      const refusal = await authorize(req, current, call, message);
      if (refusal) return rpcResult(message.id, { content: [{ type: "text", text: refusal }], isError: true });
    }

    const headers = upstreamHeaders(req, server, readVariables(configPath));
    let upstream: Response;
    try {
      upstream = await fetch(server.url, { method: req.method, headers, body, signal: req.signal });
    } catch (error) {
      return Response.json({ error: `MCP server "${serverName}" cannot be reached: ${(error as Error).message}` }, { status: 502 });
    }

    if (message?.method === "tools/list" && upstream.ok) {
      return filterToolList(upstream, message.id, (tool) => canList(current.rules, caller.agent, serverName, tool));
    }
    return new Response(upstream.body, { status: upstream.status, headers: pickHeaders(upstream.headers, FORWARDED_RESPONSE_HEADERS) });
  }

  /** Records the call and applies the rules. Returns the refusal text, or null when the call may go upstream. */
  async function authorize(req: Request, current: GatewayConfig, call: ToolCall, message: RpcMessage): Promise<string | null> {
    const { effect, reason } = decide(current.rules, call);
    const row = await store.add({
      ...call,
      input: JSON.stringify(message.params?.arguments ?? {}).slice(0, MAX_AUDIT_INPUT),
      decision: effect === "approve" ? "pending" : effect,
      reason,
      // traceparent is "version-traceid-spanid-flags".
      trace_id: req.headers.get("traceparent")?.split("-")[1] ?? null,
    });
    const target = `${call.server}.${call.tool}`;
    if (effect === "allow") return null;
    if (effect === "deny") return `The Acris gateway denied ${target}. ${reason}`;

    const decision = await waitForApproval(row.id, req.signal);
    if (decision === "approved") return null;
    return decision === "rejected" ? `A person rejected the call to ${target}.` : `Nobody approved the call to ${target} in time.`;
  }

  /** Waits until a person settles the call. The call expires on timeout or when the agent stops waiting. */
  async function waitForApproval(id: number, signal: AbortSignal) {
    const deadline = Date.now() + (opts.approvalTimeoutMs ?? APPROVAL_TIMEOUT_MS);
    while (Date.now() < deadline && !signal.aborted) {
      const decision = (await store.get(id))?.decision;
      if (decision !== "pending") return decision;
      await sleep(APPROVAL_POLL_MS);
    }
    await store.settle(id, "expired", null);
    return (await store.get(id))?.decision;
  }

  // --- admin API ------------------------------------------------------------

  app.use("/config", adminOnly);
  app.use("/audit", adminOnly);
  app.use("/approvals/*", adminOnly);

  async function adminOnly(c: Context, next: () => Promise<void>) {
    const { admin } = config();
    if (!admin.token_sha256) return c.json({ error: "The admin API is off. Set admin.token_sha256 in the gateway config." }, 403);
    if (!tokenMatches(bearer(c), admin.token_sha256)) return c.json({ error: "Missing or wrong admin token." }, 401);
    return next();
  }

  app.get("/config", (c) => c.json(describeConfig(config())));

  app.get("/audit", async (c) => {
    const decision = (c.req.query("decision") || undefined) as AuditDecision | undefined;
    const audit = await store.list({ agent: c.req.query("agent") || undefined, decision, limit: Number(c.req.query("limit") ?? 50) });
    return c.json({ audit });
  });

  app.post("/approvals/:id", async (c) => {
    const { decision, by } = await c.req.json<{ decision: string; by?: string }>();
    if (decision !== "approved" && decision !== "rejected") return c.json({ error: 'Decision must be "approved" or "rejected".' }, 400);
    const row = await store.settle(Number(c.req.param("id")), decision, by || "admin");
    return row ? c.json(row) : c.json({ error: "No pending call with this id." }, 404);
  });

  return { fetch: app.fetch, close: () => store.close() };
}

function bearer(c: Context): string {
  return c.req.header("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
}

/** Removes the tools the agent may not call, so the model never sees them. */
async function filterToolList(upstream: Response, id: RpcMessage["id"], visible: (tool: string) => boolean): Promise<Response> {
  const headers = pickHeaders(upstream.headers, ["mcp-session-id"]);
  const reply = await readRpcReply(upstream, id);
  if (!Array.isArray(reply?.result?.tools)) {
    return Response.json(reply ?? { error: "The MCP server sent no tool list." }, { status: reply ? 200 : 502, headers });
  }
  reply.result.tools = reply.result.tools.filter((tool: { name: string }) => visible(tool.name));
  return Response.json(reply, { headers });
}

/** Reads the reply to one request from a JSON body or from an SSE body. */
async function readRpcReply(res: Response, id: RpcMessage["id"]): Promise<any> {
  const text = await res.text();
  try {
    if (!res.headers.get("content-type")?.includes("text/event-stream")) return JSON.parse(text);
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith("data:")) continue;
      const event = JSON.parse(line.slice("data:".length));
      if (event.id === id) return event;
    }
  } catch {
    // Falls through to undefined, which the caller reports as a bad upstream reply.
  }
  return undefined;
}

function upstreamHeaders(req: Request, server: McpServer, vars: Record<string, string>): Headers {
  // The agent's own Authorization header stops here. Only the configured upstream credentials go on.
  const headers = pickHeaders(req.headers, FORWARDED_REQUEST_HEADERS);
  for (const [name, value] of Object.entries(server.headers ?? {})) headers.set(name, expand(value, vars));
  return headers;
}

function expand(value: string, vars: Record<string, string>): string {
  return value.replace(/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (_, name: string) => {
    if (!vars[name]) throw new Error(`The gateway config uses \${${name}}, which is not set in the environment or the .env file.`);
    return vars[name];
  });
}

function pickHeaders(from: Headers, names: string[]): Headers {
  const headers = new Headers();
  for (const name of names) {
    const value = from.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

function parseMessage(body: string | undefined): RpcMessage | RpcMessage[] | undefined {
  if (!body) return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}

function rpcResult(id: RpcMessage["id"], result: unknown): Response {
  return Response.json({ jsonrpc: "2.0", id, result });
}
