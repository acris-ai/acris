// Decides whether a tool call is allowed, denied or waits for approval. It has no I/O, so the rules are easy to test.
import type { Effect, Rule } from "./config.ts";

/** One tool call: who makes it, for whom, and which tool. `user` is null when the agent acts as itself. */
export type ToolCall = { agent: string; user: string | null; server: string; tool: string };

/**
 * Decides one tool call. A deny rule wins over an approve rule, which wins over an allow rule.
 * A call that no rule matches is denied.
 */
export function decide(rules: Rule[], call: ToolCall): { effect: Effect; reason: string | null } {
  const effects = new Set(rules.filter((rule) => matches(rule, call)).map((rule) => rule.effect));
  if (effects.has("deny")) return { effect: "deny", reason: "A deny rule matches this call." };
  if (effects.has("approve")) return { effect: "approve", reason: "A person must approve this call." };
  if (effects.has("allow")) return { effect: "allow", reason: null };
  return { effect: "deny", reason: "No rule allows this call." };
}

/**
 * Whether an agent can see a tool in the tool list. The agent lists tools once, before any user is known,
 * so rules that name a user count here when they allow and are skipped when they deny.
 */
export function canList(rules: Rule[], agent: string, server: string, tool: string): boolean {
  const listable = rules.filter((rule) => rule.user === undefined || rule.effect !== "deny").map(({ user, ...rule }) => rule);
  return decide(listable, { agent, user: null, server, tool }).effect !== "deny";
}

function matches(rule: Rule, call: ToolCall): boolean {
  if (rule.user !== undefined && (!call.user || !glob(rule.user, call.user))) return false;
  return (
    glob(rule.agent ?? "*", call.agent) &&
    glob(rule.server ?? "*", call.server) &&
    (rule.tools ?? ["*"]).some((pattern) => glob(pattern, call.tool))
  );
}

/** `*` matches any text, including none. Every other character matches itself. */
function glob(pattern: string, value: string): boolean {
  const escaped = pattern.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${escaped.join(".*")}$`).test(value);
}
