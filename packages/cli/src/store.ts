// The database interface for versions, deployments and small values. AgentService depends only on this
// interface, so another database needs only a new class and one more case in openStore.
import { resolve } from "node:path";
import type { DatabaseConfig } from "./config.ts";
import { SqliteStore } from "./sqlite-store.ts";

export type VersionRow = {
  agent: string;
  version: string;
  semver: string;
  content_hash: string;
  git_sha: string | null;
  image: string;
  created_at: number;
};

export type DeploymentRow = {
  id: number;
  agent: string;
  env: string;
  action: "start" | "rollback" | "stop";
  version: string | null;
  port: number | null;
  actor: string;
  created_at: number;
};

/**
 * The agent data that the CLI keeps: the known agent folders, versions, deployments and a few small values.
 * The methods are async, so a database with a network client, such as Postgres, can implement it too.
 */
export interface Store {
  close(): Promise<void>;

  /** The folders of the agents that this computer knows, so commands find them from any folder. */
  agentDirs(): Promise<string[]>;
  addAgentDir(dir: string): Promise<void>;
  removeAgentDir(dir: string): Promise<void>;

  addVersion(row: VersionRow): Promise<void>;
  versions(agent: string): Promise<VersionRow[]>;
  version(agent: string, version: string): Promise<VersionRow | null>;
  versionsBySemver(agent: string, semver: string): Promise<VersionRow[]>;

  addDeployment(row: Omit<DeploymentRow, "id" | "created_at">): Promise<DeploymentRow>;
  deployments(agent: string, env: string, limit?: number): Promise<DeploymentRow[]>;

  /** Small values with no table of their own, such as port assignments and canvas positions. */
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

/** Opens the database that acris.yaml in this folder names. A new driver is one more case here. */
export function openStore(dir: string, database: DatabaseConfig): Store {
  switch (database.driver) {
    case "sqlite":
      return new SqliteStore(resolve(dir, database.path));
  }
}
