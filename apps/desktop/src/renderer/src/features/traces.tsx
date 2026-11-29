// The Traces page: the list of traces, one trace as a span tree, and the details of one span.
import { useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { BotIcon, ChevronRightIcon, CircleAlertIcon, CpuIcon, RefreshCwIcon, WrenchIcon, type LucideIcon } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { MessageResponse } from "@/components/ai-elements/message";
import { Button } from "@/components/ui/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { api, ApiError, type Span } from "@/lib/api";
import { ago, duration, parseMaybeJson, pretty, tokens } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useOpenTrace } from "@/lib/navigation";
import { NeedsServer } from "./needs-server";

// --- trace list ------------------------------------------------------------------

export function TraceList({
  agent,
  selected,
  onOpen,
  compact,
}: {
  agent?: string;
  selected?: string;
  onOpen: (traceId: string) => void;
  compact?: boolean;
}) {
  // The poll every 3 s is the retry, so a missing server shows at once.
  const traces = useQuery({ queryKey: ["traces", agent ?? ""], queryFn: () => api.traces(agent), refetchInterval: 3000, retry: false });
  const list = traces.data ?? [];

  if (traces.error instanceof ApiError && traces.error.problem) return <NeedsServer error={traces.error} />;

  if (traces.isSuccess && list.length === 0) {
    return <p className="p-4 text-muted-foreground">No traces yet. Chat with an agent or call a tool to create one.</p>;
  }

  return (
    <div className="divide-y">
      {list.map((t) => (
        <button
          key={t.trace_id}
          onClick={() => onOpen(t.trace_id)}
          className={cn("block w-full px-4 py-2.5 text-left hover:bg-accent/50", selected === t.trace_id && "bg-accent")}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 font-medium">
              {t.error > 0 && <CircleAlertIcon className="size-3.5 shrink-0 text-destructive" />}
              <span className="truncate">{t.input || t.name}</span>
            </span>
            <span className="shrink-0 text-xs text-muted-foreground">{ago(t.start_ns / 1e6)}</span>
          </div>
          <div className="mt-0.5 flex gap-3 text-xs text-muted-foreground">
            {!compact && <span>{t.agent}</span>}
            <span className="font-mono">{t.version}</span>
            <span>{duration((t.end_ns - t.start_ns) / 1e6)}</span>
            <span>{tokens(t.input_tokens, t.output_tokens)} tok</span>
            <span>{t.operation === "execute_tool" ? "tool call" : `${t.span_count} spans`}</span>
          </div>
        </button>
      ))}
    </div>
  );
}

export function TracesPage() {
  // The selected trace is in the URL, so a "View trace" link elsewhere can open it.
  const { traceId } = useSearch({ from: "/traces" });
  const openTrace = useOpenTrace();
  return (
    <ResizablePanelGroup direction="horizontal">
      <ResizablePanel id="trace-list" order={1} defaultSize={34} minSize={22} className="flex flex-col">
        <div className="drag flex h-12 shrink-0 items-center px-4">
          <h1 className="font-semibold">Traces</h1>
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          <TraceList selected={traceId} onOpen={openTrace} />
        </div>
      </ResizablePanel>
      <ResizableHandle />
      <ResizablePanel id="trace-detail" order={2} defaultSize={66} minSize={35}>
        {traceId ? (
          <TraceDetail key={traceId} traceId={traceId} />
        ) : (
          <div className="flex h-full items-center justify-center text-muted-foreground">Select a trace</div>
        )}
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}

// --- trace detail ----------------------------------------------------------------

type TreeRow = { span: Span; depth: number; hasChildren: boolean };

function buildTree(spans: Span[]): TreeRow[] {
  const ids = new Set(spans.map((s) => s.span_id));
  const children = new Map<string | null, Span[]>();
  for (const s of spans) {
    const parent = s.parent_span_id && ids.has(s.parent_span_id) ? s.parent_span_id : null;
    children.set(parent, [...(children.get(parent) ?? []), s]);
  }
  const rows: TreeRow[] = [];
  const walk = (parent: string | null, depth: number) => {
    for (const span of (children.get(parent) ?? []).sort((a, b) => a.start_ns - b.start_ns)) {
      rows.push({ span, depth, hasChildren: children.has(span.span_id) });
      walk(span.span_id, depth + 1);
    }
  };
  walk(null, 0);
  return rows;
}

function TraceDetail({ traceId }: { traceId: string }) {
  const trace = useQuery({
    queryKey: ["trace", traceId],
    queryFn: () => api.trace(traceId),
    refetchInterval: (q) => (q.state.data ? false : 1500),
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  const spans = trace.data?.spans ?? [];
  const rows = useMemo(() => buildTree(spans), [spans]);
  const t0 = Math.min(...spans.map((s) => s.start_ns));
  const t1 = Math.max(...spans.map((s) => s.end_ns));
  const total = Math.max(1, t1 - t0);
  const root = rows[0]?.span;
  const selected = spans.find((s) => s.span_id === selectedId) ?? root;

  // Hide rows under a collapsed span.
  const visible: TreeRow[] = [];
  let hideBelow: number | null = null;
  for (const row of rows) {
    if (hideBelow !== null && row.depth > hideBelow) continue;
    hideBelow = collapsed.has(row.span.span_id) ? row.depth : null;
    visible.push(row);
  }

  if (trace.isError)
    return <p className="p-4 text-muted-foreground">Trace not found yet. Spans arrive within a second of the call ending.</p>;
  if (!root) return <p className="p-4 text-muted-foreground">Loading…</p>;

  const chatSpans = spans.filter((s) => s.operation === "chat");
  const inTok = chatSpans.reduce((n, s) => n + (s.input_tokens ?? 0), 0);
  const outTok = chatSpans.reduce((n, s) => n + (s.output_tokens ?? 0), 0);

  return (
    <div className="flex h-full flex-col">
      <div className="drag flex h-12 shrink-0 items-center justify-between gap-3 border-b px-4">
        <div className="flex min-w-0 items-baseline gap-3">
          <h2 className="truncate font-semibold">{root.name}</h2>
          <span className="truncate font-mono text-xs text-muted-foreground">{traceId}</span>
        </div>
        <div className="flex shrink-0 items-center gap-4 text-xs text-muted-foreground">
          <span className="font-mono">{root.version}</span>
          <span>{duration(total / 1e6)}</span>
          <span>{tokens(inTok, outTok)} tok</span>
          <Button size="icon-sm" variant="ghost" className="no-drag" onClick={() => void trace.refetch()}>
            <RefreshCwIcon />
          </Button>
        </div>
      </div>
      <ResizablePanelGroup direction="vertical" className="min-h-0 flex-1">
        <ResizablePanel id="tree" order={1} defaultSize={45} minSize={20} className="overflow-auto">
          <div className="py-1">
            {visible.map(({ span, depth, hasChildren }) => {
              const left = ((span.start_ns - t0) / total) * 100;
              const width = Math.max(0.5, ((span.end_ns - span.start_ns) / total) * 100);
              const isCollapsed = collapsed.has(span.span_id);
              return (
                <div
                  key={span.span_id}
                  onClick={() => setSelectedId(span.span_id)}
                  className={cn(
                    "grid cursor-default grid-cols-[minmax(220px,40%)_1fr] items-center gap-3 px-3 py-1 text-xs hover:bg-accent/40",
                    selected?.span_id === span.span_id && "bg-accent",
                  )}
                >
                  <div className="flex min-w-0 items-center gap-1" style={{ paddingLeft: depth * 14 }}>
                    <button
                      className={cn("size-4 shrink-0 text-muted-foreground", !hasChildren && "invisible")}
                      onClick={(e) => {
                        e.stopPropagation();
                        setCollapsed((c) => {
                          const next = new Set(c);
                          if (next.has(span.span_id)) next.delete(span.span_id);
                          else next.add(span.span_id);
                          return next;
                        });
                      }}
                    >
                      <ChevronRightIcon className={cn("size-3.5 transition-transform", !isCollapsed && "rotate-90")} />
                    </button>
                    <SpanIcon span={span} />
                    <span className={cn("truncate", span.status_code === 2 && "text-destructive")}>{span.name}</span>
                    {span.input_tokens != null && span.operation === "chat" && (
                      <span className="shrink-0 text-muted-foreground">· {tokens(span.input_tokens, span.output_tokens)}</span>
                    )}
                  </div>
                  <div className="relative h-4">
                    <div className={cn("absolute top-1 h-2 rounded-sm", barColor(span))} style={{ left: `${left}%`, width: `${width}%` }} />
                    <span
                      className="absolute top-0 whitespace-nowrap text-[10px] text-muted-foreground"
                      style={left + width > 80 ? { right: `${100 - left + 1}%` } : { left: `calc(${left + width}% + 4px)` }}
                    >
                      {duration((span.end_ns - span.start_ns) / 1e6)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </ResizablePanel>
        <ResizableHandle />
        <ResizablePanel id="span" order={2} defaultSize={55} minSize={20} className="overflow-auto">
          {selected && <SpanDetail span={selected} t0={t0} />}
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}

function iconFor(span: Span): LucideIcon {
  if (span.operation === "execute_tool") return WrenchIcon;
  if (span.operation === "chat") return CpuIcon;
  return BotIcon;
}

function SpanIcon({ span }: { span: Span }) {
  const Icon = iconFor(span);
  return <Icon className="size-3.5 shrink-0 text-muted-foreground" />;
}

function barColor(span: Span): string {
  if (span.status_code === 2) return "bg-red-500/80";
  if (span.operation === "chat") return "bg-violet-500/70";
  if (span.operation === "execute_tool") return "bg-amber-500/70";
  if (span.operation === "invoke_agent") return "bg-blue-500/60";
  return "bg-neutral-400/60";
}

// --- span detail -----------------------------------------------------------------

function SpanDetail({ span, t0 }: { span: Span; t0: number }) {
  const a = span.attributes;
  const [showAll, setShowAll] = useState(false);

  return (
    <div className="space-y-5 p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="text-sm font-medium text-foreground">{span.name}</span>
        {span.operation && <Pill>{span.operation}</Pill>}
        <span>{duration((span.end_ns - span.start_ns) / 1e6)}</span>
        <span>starts +{duration((span.start_ns - t0) / 1e6)}</span>
        {span.model && <span className="font-mono">{span.model}</span>}
        {span.input_tokens != null && <span>{tokens(span.input_tokens, span.output_tokens)} tokens</span>}
      </div>

      {span.status_code === 2 && (
        <Section title="Error">
          <pre className="whitespace-pre-wrap text-xs text-destructive">{span.status_message ?? "Failed"}</pre>
        </Section>
      )}

      {a["gen_ai.system_instructions"] !== undefined && (
        <Section title="System">
          <Messages value={a["gen_ai.system_instructions"]} />
        </Section>
      )}
      {a["gen_ai.input.messages"] !== undefined && (
        <Section title="Input messages">
          <Messages value={a["gen_ai.input.messages"]} />
        </Section>
      )}
      {a["gen_ai.output.messages"] !== undefined && (
        <Section title="Output messages">
          <Messages value={a["gen_ai.output.messages"]} />
        </Section>
      )}

      {a["gen_ai.tool.call.arguments"] !== undefined && (
        <Section title="Arguments">
          <Code value={a["gen_ai.tool.call.arguments"]} />
        </Section>
      )}
      {a["gen_ai.tool.call.result"] !== undefined && (
        <Section title="Result">
          <Code value={a["gen_ai.tool.call.result"]} />
        </Section>
      )}

      <Section
        title="Attributes"
        action={
          <button className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setShowAll((v) => !v)}>
            {showAll ? "Hide" : `Show all ${Object.keys(a).length}`}
          </button>
        }
      >
        {showAll && (
          <table className="w-full text-xs">
            <tbody>
              {Object.entries(a)
                .sort(([x], [y]) => x.localeCompare(y))
                .map(([key, value]) => (
                  <tr key={key} className="border-b align-top last:border-0">
                    <td className="py-1 pr-3 font-mono text-muted-foreground">{key}</td>
                    <td className="max-w-0 py-1 font-mono">
                      <div className="max-h-40 overflow-auto whitespace-pre-wrap break-all">{pretty(value)}</div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        )}
      </Section>
    </div>
  );
}

type GenAiPart = { type?: string; content?: unknown; name?: string; arguments?: unknown; response?: unknown; result?: unknown };
type GenAiMessage = { role?: string; parts?: GenAiPart[]; content?: unknown };

/** Renders GenAI semantic-convention messages: [{ role, parts: [{ type, content | name+arguments | response }] }]. */
function Messages({ value }: { value: unknown }) {
  const parsed = parseMaybeJson(value);
  if (!Array.isArray(parsed)) return <Code value={value} />;
  return (
    <div className="space-y-2">
      {(parsed as (GenAiMessage | GenAiPart)[]).map((m, i) => {
        const msg = m as GenAiMessage;
        const parts: GenAiPart[] = msg.parts ?? (msg.role ? [{ type: "text", content: msg.content }] : [m as GenAiPart]);
        return (
          <div key={i} className="rounded-md border bg-card/60 p-2.5">
            {msg.role && <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{msg.role}</div>}
            <div className="space-y-1.5">
              {parts.map((p, j) =>
                p.type === "text" && typeof p.content === "string" ? (
                  <div key={j} className="text-sm">
                    <MessageResponse>{p.content}</MessageResponse>
                  </div>
                ) : p.type === "tool_call" ? (
                  <div key={j} className="text-xs">
                    <span className="font-medium">→ {p.name}</span> <Code value={p.arguments} inline />
                  </div>
                ) : p.type === "tool_call_response" ? (
                  <div key={j} className="text-xs">
                    <span className="font-medium">← result</span> <Code value={p.response ?? p.result} inline />
                  </div>
                ) : (
                  <Code key={j} value={p} />
                ),
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Code({ value, inline }: { value: unknown; inline?: boolean }) {
  const text = pretty(value);
  if (inline) return <code className="break-all font-mono text-muted-foreground">{text}</code>;
  return <pre className="max-h-80 overflow-auto rounded-md bg-muted/60 p-2 font-mono text-xs whitespace-pre-wrap break-all">{text}</pre>;
}

function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Pill({ children }: { children: ReactNode }) {
  return <span className="rounded bg-muted px-1.5 py-px font-mono text-[11px]">{children}</span>;
}
