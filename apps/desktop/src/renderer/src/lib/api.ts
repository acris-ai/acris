// Every call from the window to the app's own API on acris://local, with the JSON types it returns.
import type { AgentService, AgentView, Infra } from "@acrisai/cli";
import type { AcrisBridge } from "../../../preload";

declare global {
  interface Window {
    acris: AcrisBridge;
  }
}

// The main process answers this address itself. See main/local-api.ts.
const LOCAL = "acris://local";
const HEADERS = { "content-type": "application/json" };

// The agent shapes come from the CLI library, which the main process runs. Trace shapes come from the team's server.
export type { Infra };
export type Agent = AgentView;
type History = Awaited<ReturnType<AgentService["history"]>>;

export type ToolInfo = { name: string; description: string; inputSchema: JsonSchema };

export type TraceSummary = {
  trace_id: string;
  name: string;
  operation: string | null;
  agent: string | null;
  version: string | null;
  input: string | null;
  output: string | null;
  start_ns: number;
  end_ns: number;
  span_count: number;
  input_tokens: number;
  output_tokens: number;
  error: number;
};

export type Span = {
  trace_id: string;
  span_id: string;
  parent_span_id: string | null;
  name: string;
  start_ns: number;
  end_ns: number;
  status_code: number;
  status_message: string | null;
  agent: string | null;
  version: string | null;
  operation: string | null;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  input: string | null;
  output: string | null;
  attributes: Record<string, unknown>;
  events: { name: string; time_ns: number; attributes: Record<string, unknown> }[];
};

export type JsonSchema = {
  type?: string | string[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  description?: string;
  enum?: unknown[];
  items?: JsonSchema;
  default?: unknown;
};

type Health = { ok: boolean; version: string; home: string; docker: boolean };

/** Why traces cannot load: no server is set, nothing answers at its URL, or it refused the token. */
export type ServerProblem = "no-server" | "server-down" | "server-token";

/** A failed call. `problem` is set when the cause is the team's Acris server. */
export class ApiError extends Error {
  problem: ServerProblem | null;
  constructor(message: string, problem: ServerProblem | null) {
    super(message);
    this.problem = problem;
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(LOCAL + path, {
    method,
    headers: HEADERS,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; code?: ServerProblem };
  if (!res.ok) throw new ApiError(data.error ?? `${method} ${path} failed (${res.status})`, data.code ?? null);
  return data;
}

/** Reads the server's NDJSON progress stream; returns the final result. */
async function progress<T>(path: string, body: unknown, onLog: (line: string) => void): Promise<T> {
  const res = await fetch(LOCAL + path, { method: "POST", headers: HEADERS, body: JSON.stringify(body) });
  if (!res.ok || !res.body) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Request failed");
  let result: T | undefined;
  for await (const line of readLines(res.body)) {
    const event = JSON.parse(line) as { type: string; line?: string; result?: T; error?: string };
    if (event.type === "log") onLog(event.line ?? "");
    if (event.type === "error") throw new Error(event.error);
    if (event.type === "done") result = event.result;
  }
  return result as T;
}

async function* readLines(body: ReadableStream<Uint8Array<ArrayBuffer>>): AsyncGenerator<string> {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const parts = buffer.split("\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) if (part.trim()) yield part;
  }
  if (buffer.trim()) yield buffer;
}

export const api = {
  health: () => call<Health>("GET", "/api/health"),
  infra: () => call<Infra>("GET", "/api/infra"),
  createAgent: (input: { name: string; description: string; provider: string; model: string }, onLog: (l: string) => void) =>
    progress<Agent>("/api/agents", input, onLog),
  /** Adds an existing agent folder, or every agent in a folder of agents. Returns the agents that were new. */
  addAgents: (path: string) => call<Agent[]>("POST", "/api/agents/add", { path }),
  build: (name: string, bump: string | undefined, onLog: (l: string) => void) =>
    progress<{ version: string; reused: boolean }>(`/api/agents/${name}/build`, { bump }, onLog),
  start: (name: string, version: string | undefined, onLog: (l: string) => void) =>
    progress<{ version: string; port: number }>(`/api/agents/${name}/start`, { version }, onLog),
  watch: (name: string, onLog: (l: string) => void) => progress<{ url: string }>(`/api/agents/${name}/watch`, {}, onLog),
  stop: (name: string) => call("POST", `/api/agents/${name}/stop`),
  rollback: (name: string, to?: string) => call<{ version: string }>("POST", `/api/agents/${name}/rollback`, { to }),
  history: (name: string) => call<History>("GET", `/api/agents/${name}/versions`),
  tools: (name: string) => call<{ tools: ToolInfo[] }>("GET", `/api/agents/${name}/tools`).then((r) => r.tools),
  callTool: (name: string, tool: string, input: unknown) =>
    call<{ output: unknown; traceId: string }>("POST", `/api/agents/${name}/tools/${encodeURIComponent(tool)}`, input),
  traces: (agent?: string) =>
    call<{ traces: TraceSummary[] }>("GET", `/api/traces?limit=100${agent ? `&agent=${agent}` : ""}`).then((r) => r.traces),
  trace: (id: string) => call<{ traceId: string; spans: Span[] }>("GET", `/api/traces/${id}`),
  server: () => call<{ url: string | null; fromEnv: boolean }>("GET", "/api/server"),
  setServerUrl: (url: string | null) => call("PUT", "/api/server", { url }),
  chatUrl: (name: string) => `${LOCAL}/api/agents/${name}/chat`,
  chatHeaders: HEADERS,
  logsUrl: (name: string) => `${LOCAL}/api/agents/${name}/logs?follow=1&tail=300`,
};
