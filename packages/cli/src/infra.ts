// One snapshot of what runs on this computer. `acris status` prints it, and the desktop app draws it.
import { existsSync } from "node:fs";
import { delimiter, join } from "node:path";
import { ENV, type AgentService, type AgentView } from "./agents.ts";
import { dockerAvailable } from "./docker.ts";
import { serverConnection, serverFetch } from "./server.ts";

/**
 * A place where agents run. Today that is only the local Docker. A cluster or cloud that Terraform
 * creates will be one more entry, and deployments already record which environment they went to.
 */
export type Environment = { name: string; platform: "docker"; available: boolean };

/** The team's Acris server. Nothing needs it except traces, so `configured` is often false. */
export type ServerState = { configured: boolean; url: string | null; running: boolean; version: string | null; error: string | null };

export type Infra = {
  /** The Acris home folder, ~/.acris by default. */
  home: string;
  /** True when the acris command is on PATH. */
  cli: { onPath: boolean };
  environments: Environment[];
  agents: AgentView[];
  server: ServerState;
};

/** `from` is the folder whose acris.yaml names the server. The home folder gives the user's own server. */
export async function inspectInfra(svc: AgentService, from = svc.home): Promise<Infra> {
  const [docker, agents, server] = await Promise.all([dockerAvailable(), svc.list(), inspectServer(from)]);
  return {
    home: svc.home,
    cli: { onPath: onPath("acris") },
    environments: [{ name: ENV, platform: "docker", available: docker }],
    agents,
    server,
  };
}

/** Reads one trace, so a wrong token shows up here and not only on the traces page. */
async function inspectServer(from: string): Promise<ServerState> {
  const server = serverConnection(from);
  if (!server) return { configured: false, url: null, running: false, version: null, error: null };
  const state = { configured: true, url: server.url, version: null };
  let res: Response;
  try {
    res = await serverFetch(server, "/api/traces?limit=1", { signal: AbortSignal.timeout(2000) });
  } catch {
    return { ...state, running: false, error: `Nothing answers at ${server.url}.` };
  }
  const version = res.headers.get("x-acris-version");
  if (res.status === 401)
    return {
      ...state,
      running: true,
      version,
      error: "The server refused the token. Set the right token in ACRIS_SERVER_TOKEN or in the app's settings.",
    };
  if (!res.ok)
    return { ...state, running: true, version, error: `The server answered with status ${res.status}. Is this an Acris server?` };
  return { ...state, running: true, version, error: null };
}

/** Looks for the command in PATH without running it, because the desktop app polls this snapshot. */
function onPath(cmd: string): boolean {
  return (process.env.PATH ?? "").split(delimiter).some((dir) => dir && existsSync(join(dir, cmd)));
}
