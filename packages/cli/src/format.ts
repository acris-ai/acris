// Formats the text the CLI prints for people: colors, tables, durations and ages.

/** Whether a stream shows colors. NO_COLOR and FORCE_COLOR decide first, as they do for Commander. */
export function hasColors(stream: NodeJS.WriteStream): boolean {
  const force = process.env.FORCE_COLOR;
  if (process.env.NO_COLOR || force === "0" || force === "false") return false;
  return force !== undefined || Boolean(stream.isTTY && stream.hasColors?.());
}

// Colors only in a terminal, so piped output stays plain text.
const tty = hasColors(process.stdout);
// Each color turns off only itself, so a command colored inside dim text keeps the rest dim.
const paint =
  (on: string, off: string) =>
  (s: string, colors = tty) =>
    colors ? `\x1b[${on}m${s}\x1b[${off}m` : s;
export const bold = paint("1", "22");
export const dim = paint("2", "22");
export const red = paint("31", "39");
export const green = paint("32", "39");
export const yellow = paint("33", "39");
export const cyan = paint("36", "39");

/**
 * Text marks commands, options and settings with backticks, as Markdown does. A terminal shows them in cyan
 * instead. Piped output and JSON keep the backticks, so people and agents can still tell them apart.
 */
export const marked = (text: string, colors = tty) => (colors ? text.replace(/`([^`]+)`/g, (_, code: string) => cyan(code, true)) : text);

/** Lines up rows in columns. Color codes do not count toward a column's width. */
export function table(head: string[], rows: string[][]): string {
  const width = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "").length;
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => width(r[i] ?? ""))));
  const line = (cells: string[]) =>
    cells
      .map((c, i) => c + " ".repeat(widths[i]! - width(c)))
      .join("  ")
      .trimEnd();
  return [dim(line(head)), ...rows.map(line)].join("\n");
}

export function ms(n: number): string {
  return n < 1000 ? `${Math.round(n)}ms` : `${(n / 1000).toFixed(1)}s`;
}

export function ago(epochMs: number): string {
  const s = Math.round((Date.now() - epochMs) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
