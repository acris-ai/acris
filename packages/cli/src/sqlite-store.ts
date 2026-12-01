// The SQLite implementation of Store, which is the only one today. Its file is ~/.acris/acris.db.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { DeploymentRow, Store, VersionRow } from "./store.ts";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS agents (dir TEXT PRIMARY KEY, added_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS versions (
  agent TEXT NOT NULL,
  version TEXT NOT NULL,
  semver TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  git_sha TEXT,
  image TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (agent, version)
);
CREATE TABLE IF NOT EXISTS deployments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent TEXT NOT NULL,
  env TEXT NOT NULL,
  action TEXT NOT NULL,
  version TEXT,
  port INTEGER,
  actor TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS deployments_agent ON deployments (agent, env, id);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

/** The default store: one SQLite file through node:sqlite, which Node, Bun and Electron all ship. */
export class SqliteStore implements Store {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    // The CLI and the desktop app can open the file at the same time. WAL lets one read while the other writes,
    // and the timeout makes a writer wait instead of failing.
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    this.db.exec(SCHEMA);
  }

  async close() {
    this.db.close();
  }

  // --- agents ---------------------------------------------------------------

  async agentDirs(): Promise<string[]> {
    return (this.db.prepare("SELECT dir FROM agents ORDER BY added_at").all() as { dir: string }[]).map((r) => r.dir);
  }

  async addAgentDir(dir: string) {
    this.db.prepare("INSERT OR IGNORE INTO agents (dir, added_at) VALUES (?, ?)").run(dir, Date.now());
  }

  async removeAgentDir(dir: string) {
    this.db.prepare("DELETE FROM agents WHERE dir = ?").run(dir);
  }

  // --- versions -------------------------------------------------------------

  async addVersion(row: VersionRow) {
    this.db
      .prepare(
        `INSERT OR REPLACE INTO versions (agent, version, semver, content_hash, git_sha, image, created_at)
         VALUES ($agent, $version, $semver, $content_hash, $git_sha, $image, $created_at)`,
      )
      .run(row);
  }

  async versions(agent: string): Promise<VersionRow[]> {
    return this.db.prepare("SELECT * FROM versions WHERE agent = ? ORDER BY created_at DESC").all(agent) as VersionRow[];
  }

  async version(agent: string, version: string): Promise<VersionRow | null> {
    const row = this.db.prepare("SELECT * FROM versions WHERE agent = ? AND version = ?").get(agent, version);
    return (row as VersionRow | undefined) ?? null;
  }

  async versionsBySemver(agent: string, semver: string): Promise<VersionRow[]> {
    return this.db.prepare("SELECT * FROM versions WHERE agent = ? AND semver = ?").all(agent, semver) as VersionRow[];
  }

  // --- deployments ----------------------------------------------------------

  async addDeployment(row: Omit<DeploymentRow, "id" | "created_at">): Promise<DeploymentRow> {
    return this.db
      .prepare(
        `INSERT INTO deployments (agent, env, action, version, port, actor, created_at)
         VALUES ($agent, $env, $action, $version, $port, $actor, $created_at) RETURNING *`,
      )
      .get({ ...row, created_at: Date.now() }) as DeploymentRow;
  }

  async deployments(agent: string, env: string, limit = 50): Promise<DeploymentRow[]> {
    return this.db
      .prepare("SELECT * FROM deployments WHERE agent = ? AND env = ? ORDER BY id DESC LIMIT ?")
      .all(agent, env, limit) as DeploymentRow[];
  }

  // --- key/value ------------------------------------------------------------

  async get<T>(key: string): Promise<T | undefined> {
    const row = this.db.prepare("SELECT value FROM kv WHERE key = ?").get(key) as { value: string } | undefined;
    return row ? (JSON.parse(row.value) as T) : undefined;
  }

  async set(key: string, value: unknown) {
    this.db.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)").run(key, JSON.stringify(value));
  }
}
