// The board view of the command center: the state of every part as tiles.
import { useNavigate } from "@tanstack/react-router";
import { ago } from "@/lib/format";
import { useOpenTrace } from "@/lib/navigation";
import { List } from "./blocks";
import { Icon } from "./icon";
import { PANEL_W } from "./panel";
import { count, folderName, hostOf, type Live, type Part } from "./parts";
import { RequestPath } from "./request-path";
import { Dot, Stat, StatusText, Tile, type Alert } from "./ui";

/** The state of every part as tiles. A tile opens the part in the panel, or the page that lists it. */
export function BoardView({ data, alerts, panelOpen }: { data: Live; alerts: Alert[]; panelOpen: boolean }) {
  const navigate = useNavigate();
  const openTrace = useOpenTrace();
  const { infra, parts } = data;
  const agents = infra.agents;
  const running = agents.filter((a) => a.status === "running").length;
  const server = parts.get("server")!;
  const models = [...parts.values()].filter((p) => p.kind === "model");
  const tile = (id: string) => ({ id, selected: data.selected === id, onSelect: data.select });

  return (
    <div className="cc-scroll absolute inset-0 overflow-auto" onClick={() => data.select(null)}>
      <div
        className="cc-board-wrap relative min-w-[640px] pb-8 pl-7 pt-[84px] transition-[padding] duration-300"
        style={{ paddingRight: panelOpen ? PANEL_W + 36 : 28 }}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[320px] overflow-hidden" aria-hidden>
          <div className="cc-ghost">Local</div>
        </div>
        <header className="relative flex flex-wrap items-end gap-x-12 gap-y-8">
          <div className="shrink-0">
            <div className="mb-2 text-[12.5px] cc-muted">Workspace</div>
            <h1 className="cc-hero-title">{folderName(infra.workspace)}</h1>
            <div className="mt-4 flex gap-5 text-[12.5px]">
              <Stat value={`${running}/${agents.length}`} label="agents running" />
              <Stat value={String(data.traces.length)} label="recent traces" />
            </div>
            {alerts.length > 0 && (
              <button
                className="cc-cta mt-4"
                onClick={(e) => {
                  e.stopPropagation();
                  data.select(alerts[0].node);
                }}
              >
                {count(alerts.length, "thing")} {alerts.length === 1 ? "needs" : "need"} attention <b>Review</b>
              </button>
            )}
          </div>
          <RequestPath data={data} />
        </header>

        <div className="cc-board relative mt-9">
          <Tile
            id=""
            title=""
            span={2}
            onSelect={() => void navigate({ to: "/command" })}
            status={<StatusText tone="ok" text={`${running} of ${count(agents.length, "agent")} running`} />}
          >
            <div className="cc-cat">
              {agents.length}
              <b>{agents.length === 1 ? "agent" : "agents"}</b>
            </div>
            <div className="cc-tile-row gap-1.5">
              {agents.map((a) => {
                const p = parts.get(`agent:${a.name}`)!;
                return (
                  <span key={a.name} title={`${a.name}: ${p.status}`}>
                    <Dot tone={p.tone} />
                  </span>
                );
              })}
            </div>
          </Tile>
          {agents.map((a) => {
            const p = parts.get(`agent:${a.name}`)!;
            return (
              <Tile
                key={a.name}
                {...tile(p.id)}
                title={a.name}
                sub={[a.manifest?.model.id, `v${a.version}`].filter(Boolean).join(", ")}
                status={<StatusText tone={p.tone} text={p.status} />}
              />
            );
          })}
          {agents.length === 0 && (
            <Tile
              id=""
              title="No agents yet"
              sub="Create one from a template, then edit its code in your IDE."
              onSelect={data.newAgent}
              status={<StatusText tone="muted" text="New agent" />}
            />
          )}

          <Tile
            {...tile("server")}
            title="Acris server"
            sub={infra.server.configured ? hostOf(infra.server.url ?? "") : "Keeps the team's traces"}
            status={<StatusText tone={server.tone} text={server.status} />}
          />
          {infra.environments.map((e) => (
            <Tile
              key={e.name}
              {...tile(`env:${e.name}`)}
              title="Docker"
              sub={`Environment ${e.name}`}
              status={<StatusText tone={e.available ? "ok" : "red"} text={e.available ? "Running" : "Not running"} />}
            />
          ))}

          <Tile
            id=""
            title=""
            onSelect={() => models[0] && data.select(models[0].id)}
            status={<StatusText tone="ok" text={models.length ? models.map((m) => m.name).join(", ") : "None yet"} />}
          >
            <div className="cc-cat">
              Model<b>providers</b>
            </div>
            <div className="cc-tile-row">
              <Glyphs parts={models} onSelect={data.select} />
            </div>
          </Tile>

          <Tile
            id=""
            span={2}
            title="Recent traces"
            onSelect={() => (infra.server.configured ? void navigate({ to: "/traces" }) : data.select("server"))}
          >
            <List
              empty={
                infra.server.configured
                  ? "No traces yet. Agents send them when they run."
                  : "Traces need your team's Acris server. Open it to set one up."
              }
              rows={data.traces.slice(0, 4).map((t) => ({
                key: t.trace_id,
                left: t.agent ?? t.name,
                middle: t.input ?? t.name,
                right: ago(t.start_ns / 1e6),
                tone: t.error ? "red" : undefined,
                open: () => openTrace(t.trace_id),
              }))}
            />
          </Tile>
        </div>
      </div>
    </div>
  );
}

function Glyphs({ parts, onSelect }: { parts: Part[]; onSelect: (id: string) => void }) {
  return (
    <div className="flex">
      {parts.map((p) => (
        <button
          key={p.id}
          className="cc-glyph"
          title={p.name}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(p.id);
          }}
        >
          <Icon icon={p.icon} size={14} />
        </button>
      ))}
    </div>
  );
}
