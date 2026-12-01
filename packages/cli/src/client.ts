// The HTTP calls the CLI commands make, to the team's server and to the agents.
// Each failure becomes a CliError, whose message tells the user what to do next.
import type { UIMessageChunk } from "ai";
import type { AgentService } from "./agents.ts";
import { serverConnection, serverFetch } from "./server.ts";

/** What to type next. The CLI prints it under the error, and as fields of the JSON error with --json. */
export type Hint = {
  usage?: string;
  arguments?: string[];
  options?: string[];
  examples?: string[];
  commands?: string[];
  agents?: string[];
};

export class CliError extends Error {
  readonly hint: Hint;
  constructor(message: string, hint: Hint = {}) {
    super(message);
    this.hint = hint;
  }
}

/** Calls the team's Acris server, which keeps the traces. `from` is the folder whose acris.yaml names it. */
export async function serverApi<T>(from: string, path: string): Promise<T> {
  const server = serverConnection(from);
  if (!server) {
    throw new CliError(
      "Traces need an Acris server, and none is set. Set `server.url` in ~/.acris/acris.yaml or a project acris.yaml, or set `ACRIS_SERVER_URL`.",
    );
  }
  let res: Response;
  try {
    res = await serverFetch(server, path);
  } catch {
    throw new CliError(`Nothing answers at ${server.url}. Check \`server.url\` in acris.yaml, or start the server with \`acris-server\`.`);
  }
  if (res.status === 401) throw new CliError("The Acris server refused the token. Set the right one in `ACRIS_SERVER_TOKEN`.");
  if (!res.ok) throw new CliError(await errorMessage(res, `GET ${path} failed with ${res.status}`));
  return (await res.json()) as T;
}

/** Calls an agent's own HTTP API, as any client would. */
export async function agentRequest(svc: AgentService, name: string, method: string, path: string, body?: unknown): Promise<Response> {
  const { url, headers } = await svc.target(name);
  let res: Response;
  try {
    res = await fetch(url + path, {
      method,
      headers: { ...headers, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new CliError(`"${name}" is not running. Start it with \`acris agent watch ${name}\`.`);
  }
  if (!res.ok) throw new CliError(await errorMessage(res, `${path} failed with ${res.status}`));
  return res;
}

/** The `error` field of a failed response's JSON body, or the fallback when the body has none. */
async function errorMessage(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  return body.error ?? fallback;
}

/** The chunks of an agent's /v1/chat reply, which is the AI SDK's UI message stream over server-sent events. */
export async function* chatChunks(res: Response): AsyncGenerator<UIMessageChunk> {
  for await (const line of lines(res.body!)) {
    if (line.startsWith("data: ") && line !== "data: [DONE]") yield JSON.parse(line.slice("data: ".length)) as UIMessageChunk;
  }
}

async function* lines(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    const parts = buffer.split("\n");
    buffer = parts.pop() ?? "";
    for (const part of parts) if (part.trim()) yield part;
  }
  if (buffer.trim()) yield buffer;
}
