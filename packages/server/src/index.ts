// The library entry of @acrisai/server. The acris-server command and the tests start the server through it.
import { serve } from "@hono/node-server";
import { homedir } from "node:os";
import { join } from "node:path";
import { createApi } from "./api.ts";
import { dockerBridgeIp } from "./docker.ts";
import { openTraceStore, type DatabaseConfig } from "./trace-store.ts";

export { createApi, SERVER_VERSION } from "./api.ts";
export { openTraceStore, SqliteTraceStore, type DatabaseConfig, type SpanRow, type TraceStore, type TraceSummary } from "./trace-store.ts";
export { parseOtlp } from "./otlp.ts";

export const DEFAULT_PORT = 4100;
export const DEFAULT_DATABASE: DatabaseConfig = { driver: "sqlite", path: join(homedir(), ".acris", "server.db") };

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1"]);

export type ServerOptions = { port?: number; host?: string; database?: DatabaseConfig; token?: string };

export function startServer(opts: ServerOptions = {}) {
  const port = opts.port ?? DEFAULT_PORT;
  const host = opts.host ?? "127.0.0.1";
  if (!LOOPBACK.has(host) && !opts.token) {
    throw new Error(
      `Set ACRIS_SERVER_TOKEN before the server listens on ${host}. Without a token, anyone on the network can read the traces.`,
    );
  }
  const traces = openTraceStore(opts.database ?? DEFAULT_DATABASE);
  const { fetch } = createApi({ traces, token: opts.token });
  const server = serve({ fetch, port, hostname: host });
  // Agent containers on this machine send traces to host.docker.internal. Docker Engine on Linux needs one more address.
  if (LOOPBACK.has(host)) void dockerBridgeIp().then((ip) => ip && serve({ fetch, port, hostname: ip }).on("error", () => {}));
  return { server, port, host, traces };
}
