// Keeps spans in SQLite and answers the trace queries that the API serves.
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

export type DatabaseConfig = { driver: "sqlite"; path: string };

export type SpanRow = {
  trace_id: string;
  span_id: string;
  parent_span_id: string | null;
  name: string;
  kind: number;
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
  /** Plain text of what went in and came out, for agent and tool spans. */
  input: string | null;
  output: string | null;
  attributes: string;
  events: string;
};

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

/**
 * The traces the server receives.
 * The methods are async, so a database with a network client, such as Postgres, can implement it too.
 */
export interface TraceStore {
  close(): Promise<void>;
  insertSpans(rows: SpanRow[]): Promise<void>;
  traces(filter?: { agent?: string; limit?: number }): Promise<TraceSummary[]>;
  trace(traceId: string): Promise<SpanRow[]>;
}

/** Opens the server's database. A relative path starts at the current folder. A new driver is one more case here. */
export function openTraceStore(database: DatabaseConfig): TraceStore {
  switch (database.driver) {
    case "sqlite":
      return new SqliteTraceStore(resolve(database.path));
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS spans (
  trace_id TEXT NOT NULL,
  span_id TEXT NOT NULL PRIMARY KEY,
  parent_span_id TEXT,
  name TEXT NOT NULL,
  kind INTEGER NOT NULL,
  -- REAL, because epoch nanoseconds are above 2^53 and node:sqlite refuses to read such integers.
  start_ns REAL NOT NULL,
  end_ns REAL NOT NULL,
  status_code INTEGER NOT NULL,
  status_message TEXT,
  agent TEXT,
  version TEXT,
  operation TEXT,
  model TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  input TEXT,
  output TEXT,
  attributes TEXT NOT NULL,
  events TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS spans_trace ON spans (trace_id);
CREATE INDEX IF NOT EXISTS spans_root ON spans (parent_span_id, start_ns);
`;

export class SqliteTraceStore implements TraceStore {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    // WAL lets the API read while the OTLP route writes. The timeout makes a writer wait instead of failing.
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    this.db.exec(SCHEMA);
  }

  async close() {
    this.db.close();
  }

  async insertSpans(rows: SpanRow[]) {
    const insert = this.db.prepare(
      `INSERT OR REPLACE INTO spans (trace_id, span_id, parent_span_id, name, kind, start_ns, end_ns, status_code,
        status_message, agent, version, operation, model, input_tokens, output_tokens, input, output, attributes, events)
       VALUES ($trace_id, $span_id, $parent_span_id, $name, $kind, $start_ns, $end_ns, $status_code,
        $status_message, $agent, $version, $operation, $model, $input_tokens, $output_tokens, $input, $output,
        $attributes, $events)`,
    );
    this.db.exec("BEGIN");
    try {
      for (const row of rows) insert.run(row);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async traces(filter: { agent?: string; limit?: number } = {}): Promise<TraceSummary[]> {
    // The root is the HTTP span, which ends before a streamed reply does. The name, input and output
    // come from the first agent or tool span instead, and the end time from the last span to finish.
    // Tokens come only from model-call ("chat") spans, because invoke_agent and step spans repeat them.
    return this.db
      .prepare(
        `SELECT r.trace_id, COALESCE(m.name, r.name) AS name, m.operation, r.agent, r.version, m.input, m.output,
                r.start_ns,
                (SELECT MAX(end_ns) FROM spans s WHERE s.trace_id = r.trace_id) AS end_ns,
                (SELECT COUNT(*) FROM spans s WHERE s.trace_id = r.trace_id) AS span_count,
                (SELECT COALESCE(SUM(input_tokens), 0) FROM spans s WHERE s.trace_id = r.trace_id AND s.operation = 'chat') AS input_tokens,
                (SELECT COALESCE(SUM(output_tokens), 0) FROM spans s WHERE s.trace_id = r.trace_id AND s.operation = 'chat') AS output_tokens,
                (SELECT COUNT(*) FROM spans s WHERE s.trace_id = r.trace_id AND s.status_code = 2) AS error
         FROM spans r
         LEFT JOIN spans m ON m.span_id = (
           SELECT span_id FROM spans s
           WHERE s.trace_id = r.trace_id AND s.operation IN ('invoke_agent', 'execute_tool')
           ORDER BY s.start_ns LIMIT 1)
         WHERE r.parent_span_id IS NULL AND ($agent IS NULL OR r.agent = $agent)
         ORDER BY r.start_ns DESC
         LIMIT $limit`,
      )
      .all({ agent: filter.agent ?? null, limit: filter.limit ?? 50 }) as TraceSummary[];
  }

  async trace(traceId: string): Promise<SpanRow[]> {
    return this.db.prepare("SELECT * FROM spans WHERE trace_id = ? ORDER BY start_ns").all(traceId) as SpanRow[];
  }
}
