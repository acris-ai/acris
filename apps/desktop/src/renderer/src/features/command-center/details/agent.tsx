// The panel for one agent: an overview with its next step, and tabs for chat, tools, traces, versions and logs.
import { useState, type ReactNode } from "react";
import { ago } from "@/lib/format";
import { useOpenTrace } from "@/lib/navigation";
import { ChatTab } from "../../chat-tab";
import { LogsTab } from "../../logs-tab";
import { ToolsTab } from "../../tools-tab";
import { TraceList } from "../../traces";
import { useAgentActions } from "../../use-agent-actions";
import { VersionsTab } from "../../versions-tab";
import { Hero, List, Stack, StartDocker } from "../blocks";
import type { Live, Part } from "../parts";
import { Fields, Section, Segmented, TONE_COLOR } from "../ui";

type Tab = "overview" | "chat" | "tools" | "traces" | "versions" | "logs";

const TABS: [Tab, string][] = [
  ["overview", "Overview"],
  ["chat", "Chat"],
  ["tools", "Tools"],
  ["traces", "Traces"],
  ["versions", "Versions"],
  ["logs", "Logs"],
];

/** Everything about one agent, in the panel next to the canvas. */
export function AgentDetail({ part, data }: { part: Part; data: Live }) {
  const a = part.agent!;
  const [tab, setTab] = useState<Tab>("overview");
  const openTrace = useOpenTrace();
  return (
    <>
      <div className="shrink-0 px-4 pb-2 pt-3">
        <Segmented id={`agent-${a.name}`} value={tab} options={TABS} onChange={setTab} />
      </div>
      {tab === "overview" && (
        <Scroll className="px-5 pb-6 pt-1">
          <Overview part={part} data={data} />
        </Scroll>
      )}
      {tab === "chat" && (
        <div className="min-h-0 flex-1">
          <ChatTab agent={a} />
        </div>
      )}
      {tab === "tools" && (
        <Scroll>
          <ToolsTab agent={a} />
        </Scroll>
      )}
      {tab === "traces" && (
        <Scroll>
          <TraceList agent={a.name} onOpen={openTrace} compact />
        </Scroll>
      )}
      {tab === "versions" && (
        <Scroll>
          <VersionsTab agent={a} />
        </Scroll>
      )}
      {tab === "logs" && (
        <div className="min-h-0 flex-1">
          <LogsTab agent={a} />
        </div>
      )}
    </>
  );
}

function Scroll({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={`cc-scroll min-h-0 flex-1 overflow-y-auto ${className ?? ""}`}>{children}</div>;
}

function Overview({ part, data }: { part: Part; data: Live }) {
  const a = part.agent!;
  const actions = useAgentActions(a);
  const openTrace = useOpenTrace();
  const running = a.status === "running" || a.status === "starting";
  const watching = running && a.mode === "watch";
  const noDocker = a.status === "unknown";
  return (
    <>
      <Hero title={part.status}>{explain(part)}</Hero>
      {a.status === "unknown" && (
        <div className="-mt-2 mb-7">
          <StartDocker />
        </div>
      )}
      <Stack>
        <div className="-mt-3 flex flex-wrap gap-2">
          {actions.busy ? (
            <button className="cc-btn" disabled>
              {actions.busyLabel}
            </button>
          ) : running ? (
            <>
              {!watching && (
                <button className="cc-btn" onClick={actions.start} title="Builds the code if it changed, then starts it again">
                  Restart
                </button>
              )}
              <button className={watching ? "cc-btn" : "cc-btn-ghost"} onClick={actions.stop}>
                Stop
              </button>
            </>
          ) : (
            <>
              <button className="cc-btn" disabled={noDocker} onClick={actions.start} title="Builds the code if it changed, then starts it">
                Start
              </button>
              <button
                className="cc-btn-ghost"
                disabled={noDocker}
                onClick={actions.watch}
                title="Runs the code in the folder and reloads it on every save"
              >
                Start in watch mode
              </button>
            </>
          )}
          <button className="cc-btn-ghost" onClick={() => void window.acris.openInEditor(a.dir)}>
            Open in IDE
          </button>
          {a.missingEnv.length > 0 && (
            <button className="cc-btn-ghost" onClick={() => void window.acris.openInEditor(`${a.dir}/.env`)}>
              Open .env
            </button>
          )}
        </div>
        {actions.error && (
          <p className="-mt-4 text-[12px]" style={{ color: TONE_COLOR.red }}>
            {actions.error}
          </p>
        )}
        <Section title="Details">
          <Fields
            fields={[
              ["Status", part.status],
              ["Running", a.runningVersion ?? "nothing"],
              ["Latest", a.version],
              ["Port", String(a.port)],
              ["Model", a.manifest ? `${a.manifest.model.provider} / ${a.manifest.model.id}` : "known after the first run"],
              ["Folder", a.dir],
            ]}
          />
        </Section>
        <Section title="Recent traces">
          <List
            empty="No traces yet."
            rows={data.traces
              .filter((t) => t.agent === a.name)
              .slice(0, 6)
              .map((t) => ({
                key: t.trace_id,
                left: ago(t.start_ns / 1e6),
                middle: t.input ?? t.name,
                right: t.error ? "error" : "",
                tone: t.error ? "red" : undefined,
                open: () => openTrace(t.trace_id),
              }))}
          />
        </Section>
      </Stack>
    </>
  );
}

/** What the agent's state means, and the next step when it needs one. */
function explain(part: Part): string | undefined {
  const a = part.agent!;
  if (a.status === "unknown") return "Start Docker to run this agent.";
  if (a.missingEnv.length) return `Add ${a.missingEnv.join(", ")} to ${a.name}/.env, then start it.`;
  if (a.status === "running" && a.mode === "watch") return `It answers on 127.0.0.1:${a.port} and reloads on every save.`;
  if (a.status === "running") return `It answers on 127.0.0.1:${a.port}. Restart it after you change the code, or use watch mode.`;
  if (a.status === "error" || a.status === "unhealthy") return "Read the Logs tab to see why.";
  if (a.status === "stopped") return "Start it to try it. Watch mode reloads it on every save.";
  return undefined;
}
