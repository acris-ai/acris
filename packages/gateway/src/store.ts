// The audit log and the approval queue, kept in SQLite. Every tool call that reaches the gateway gets one row.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export type AuditDecision = "allow" | "deny" | "pending" | "approved" | "rejected" | "expired";

/** One tool call that reached the gateway. A call that waits for approval has the decision "pending". */
export type AuditRow = {
  id: number;
  created_at: number;
  agent: string;
  user: string | null;
  server: string;
  tool: string;
  /** The call's arguments as JSON, cut to a fixed length. */
  input: string | null;
  decision: AuditDecision;
  reason: string | null;
  decided_by: string | null;
  trace_id: string | null;
};

/**
 * The audit log. Waiting approvals live here too, as rows with the decision "pending".
 * The methods are async, so a database with a network client, such as Postgres, can implement it too.
 */
export interface AuditStore {
  close(): Promise<void>;
  add(row: Omit<AuditRow, "id" | "created_at" | "decided_by">): Promise<AuditRow>;
  list(filter?: { agent?: string; decision?: AuditDecision; limit?: number }): Promise<AuditRow[]>;
  get(id: number): Promise<AuditRow | null>;
  /** Settles a pending call. Returns null when the call is unknown or already settled. */
  settle(id: number, decision: "approved" | "rejected" | "expired", decidedBy: string | null): Promise<AuditRow | null>;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  agent TEXT NOT NULL,
  user TEXT,
  server TEXT NOT NULL,
  tool TEXT NOT NULL,
  input TEXT,
  decision TEXT NOT NULL,
  reason TEXT,
  decided_by TEXT,
  trace_id TEXT
);
CREATE INDEX IF NOT EXISTS audit_decision ON audit (decision, id);
`;

export class SqliteAuditStore implements AuditStore {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    this.db.exec(SCHEMA);
  }

  async close() {
    this.db.close();
  }

  async add(row: Omit<AuditRow, "id" | "created_at" | "decided_by">): Promise<AuditRow> {
    return this.db
      .prepare(
        `INSERT INTO audit (created_at, agent, user, server, tool, input, decision, reason, trace_id)
         VALUES ($created_at, $agent, $user, $server, $tool, $input, $decision, $reason, $trace_id) RETURNING *`,
      )
      .get({ ...row, created_at: Date.now() }) as AuditRow;
  }

  async list(filter: { agent?: string; decision?: AuditDecision; limit?: number } = {}): Promise<AuditRow[]> {
    return this.db
      .prepare(
        `SELECT * FROM audit
         WHERE ($agent IS NULL OR agent = $agent) AND ($decision IS NULL OR decision = $decision)
         ORDER BY id DESC LIMIT $limit`,
      )
      .all({ agent: filter.agent ?? null, decision: filter.decision ?? null, limit: filter.limit ?? 50 }) as AuditRow[];
  }

  async get(id: number): Promise<AuditRow | null> {
    return (this.db.prepare("SELECT * FROM audit WHERE id = ?").get(id) as AuditRow | undefined) ?? null;
  }

  async settle(id: number, decision: "approved" | "rejected" | "expired", decidedBy: string | null): Promise<AuditRow | null> {
    const row = this.db
      .prepare("UPDATE audit SET decision = ?, decided_by = ? WHERE id = ? AND decision = 'pending' RETURNING *")
      .get(decision, decidedBy, id);
    return (row as AuditRow | undefined) ?? null;
  }
}
