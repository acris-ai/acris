// The team's Acris server is optional. Without it, agents build and run as usual and send no traces.
import { serverConfig } from "./config.ts";

export type ServerConnection = { url: string; token: string | null };

/**
 * The server for work that starts in this folder: ACRIS_SERVER_URL, then the nearest acris.yaml, then the
 * user's. Null when none is set. The token comes only from ACRIS_SERVER_TOKEN, so it never lands in a shared file.
 */
export function serverConnection(from: string): ServerConnection | null {
  const url = process.env.ACRIS_SERVER_URL || serverConfig(from)?.url;
  if (!url) return null;
  return { url: url.replace(/\/+$/, ""), token: process.env.ACRIS_SERVER_TOKEN || null };
}

/** Calls the server with the token. */
export function serverFetch(server: ServerConnection, path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (server.token) headers.set("authorization", `Bearer ${server.token}`);
  return fetch(server.url + path, { ...init, headers });
}

/** Env that makes an agent container send its traces to the server. */
export function traceEnv(server: ServerConnection | null): Record<string, string> {
  if (!server) return {};
  const env: Record<string, string> = {
    OTEL_EXPORTER_OTLP_ENDPOINT: reachableFromContainer(server.url),
    // Traces show up half a second after a call instead of the default five.
    OTEL_BSP_SCHEDULE_DELAY: "500",
  };
  // OpenTelemetry reads this variable as URL-encoded key=value pairs.
  if (server.token) env.OTEL_EXPORTER_OTLP_HEADERS = `authorization=${encodeURIComponent(`Bearer ${server.token}`)}`;
  return env;
}

/** Inside a container, 127.0.0.1 is the container itself. host.docker.internal is this machine. */
function reachableFromContainer(url: string): string {
  const parsed = new URL(url);
  if (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1") parsed.hostname = "host.docker.internal";
  return parsed.toString().replace(/\/+$/, "");
}
