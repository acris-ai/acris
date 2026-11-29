// Formats durations, ages, token counts and JSON values for display.
export function duration(ms: number): string {
  if (ms < 1) return "<1ms";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)}s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

export function ago(epochMs: number): string {
  const s = Math.max(0, Math.round((Date.now() - epochMs) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86_400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86_400)}d ago`;
}

export function tokens(input: number | null | undefined, output: number | null | undefined): string {
  if (!input && !output) return "–";
  return `${input ?? 0} → ${output ?? 0}`;
}

/** Span attributes often hold JSON strings (messages, tool args); show them parsed when they are. */
export function parseMaybeJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const t = value.trim();
  if (!(t.startsWith("{") || t.startsWith("["))) return value;
  try {
    return JSON.parse(t);
  } catch {
    return value;
  }
}

export function pretty(value: unknown): string {
  const v = parseMaybeJson(value);
  return typeof v === "string" ? v : JSON.stringify(v, null, 2);
}
