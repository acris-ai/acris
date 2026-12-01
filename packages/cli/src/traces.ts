// The server's trace responses as the CLI prints them, for `acris trace ls` and `acris trace show`.
import { bold, dim, ms, red } from "./format.ts";

/** The fields of the server's trace responses that the CLI prints. */
export type TraceSummary = {
  trace_id: string;
  name: string;
  agent: string | null;
  version: string | null;
  input: string | null;
  start_ns: number;
  end_ns: number;
  input_tokens: number;
  output_tokens: number;
  error: number;
};

export type Span = {
  span_id: string;
  parent_span_id: string | null;
  name: string;
  start_ns: number;
  end_ns: number;
  status_code: number;
  model: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  input: string | null;
  output: string | null;
  attributes: Record<string, unknown>;
};

/** Prints the spans as a tree, each with its duration, its start offset and its model and tool details. */
export function spanTree(spans: Span[]): string {
  const children = new Map<string | null, Span[]>();
  const ids = new Set(spans.map((s) => s.span_id));
  for (const s of spans) {
    const parent = s.parent_span_id && ids.has(s.parent_span_id) ? s.parent_span_id : null;
    children.set(parent, [...(children.get(parent) ?? []), s]);
  }
  const t0 = Math.min(...spans.map((s) => s.start_ns));
  const rows: string[] = [];
  const walk = (parent: string | null, prefix: string) => {
    const list = children.get(parent) ?? [];
    list.forEach((s, i) => {
      const last = i === list.length - 1;
      const branch = parent === null ? "" : last ? "└─ " : "├─ ";
      const a = s.attributes;
      const details = [
        ms((s.end_ns - s.start_ns) / 1e6),
        `+${ms((s.start_ns - t0) / 1e6)}`,
        s.model,
        s.input_tokens != null ? `${s.input_tokens}→${s.output_tokens} tok` : null,
        a["gen_ai.tool.call.arguments"] ? `args ${a["gen_ai.tool.call.arguments"]}` : null,
        a["gen_ai.tool.call.result"] ? `result ${String(a["gen_ai.tool.call.result"]).slice(0, 60)}` : null,
      ].filter(Boolean);
      const name = s.status_code === 2 ? red(s.name) : bold(s.name);
      rows.push(`${prefix}${branch}${name}  ${dim(details.join(" · "))}`);
      walk(s.span_id, prefix + (parent === null ? "" : last ? "   " : "│  "));
    });
  };
  walk(null, "");
  const main = spans.find((s) => s.input || s.output);
  if (main?.input) rows.push("", `${dim("input ")} ${main.input}`);
  if (main?.output) rows.push(`${dim("output")} ${main.output}`);
  return rows.join("\n");
}
