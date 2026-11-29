// The library entry of @acrisai/cli. The desktop app and other tools use the same code as the acris command.
import { resolve } from "node:path";
import { AgentService } from "./agents.ts";
import { ensureConfig, readConfig } from "./config.ts";
import { openStore } from "./store.ts";

export { readAgentConfig, setAgentVersion, type AgentConfig, type LocalAgent } from "./agent-config.ts";
export * from "./agents.ts";
export { readConfig, setServerUrl, type DatabaseConfig, type ServerConfig, type WorkspaceConfig } from "./config.ts";
export { dockerAvailable, DockerUnavailableError } from "./docker.ts";
export { inspectInfra, type Environment, type Infra, type ServerState } from "./infra.ts";
export type { ScaffoldInput } from "./scaffold.ts";
export { serverConnection, serverFetch, traceEnv, type ServerConnection } from "./server.ts";
export type { DeploymentRow, Store, VersionRow } from "./store.ts";
export { bumpSemver, contentHash } from "./versioning.ts";

/** Opens a workspace: writes acris.yaml if it is missing, then opens the database it names. */
export function openWorkspace(workspace: string): AgentService {
  const dir = resolve(workspace);
  ensureConfig(dir);
  return new AgentService(openStore(dir, readConfig(dir).database), dir);
}
