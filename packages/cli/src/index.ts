// The library entry of @acrisai/cli. The desktop app and other tools use the same code as the acris command.
import { mkdirSync } from "node:fs";
import { AgentService } from "./agents.ts";
import { ensureConfig, readConfig } from "./config.ts";
import { acrisHome } from "./home.ts";
import { openStore } from "./store.ts";

export { readAgentConfig, setAgentVersion, type AgentConfig, type LocalAgent } from "./agent-config.ts";
export * from "./agents.ts";
export { readConfig, setServerUrl, type AcrisConfig, type DatabaseConfig, type ServerConfig } from "./config.ts";
export { dockerAvailable, DockerUnavailableError } from "./docker.ts";
export { inspectInfra, type Environment, type Infra, type ServerState } from "./infra.ts";
export type { ScaffoldInput } from "./scaffold.ts";
export { serverConnection, serverFetch, traceEnv, type ServerConnection } from "./server.ts";
export type { DeploymentRow, Store, VersionRow } from "./store.ts";
export { bumpSemver, contentHash } from "./versioning.ts";

/** Opens the Acris home: writes its acris.yaml if it is missing, then opens the database it names. */
export function openHome(home = acrisHome()): AgentService {
  mkdirSync(home, { recursive: true });
  ensureConfig(home);
  return new AgentService(openStore(home, readConfig(home).database), home);
}
