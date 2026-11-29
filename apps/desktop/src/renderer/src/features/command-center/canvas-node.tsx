// Draws one part on the canvas.
import { BotIcon } from "lucide-react";
import type { CSSProperties, MouseEvent as ReactMouseEvent } from "react";
import type { Box } from "./canvas-layout";
import { Icon } from "./icon";
import { count, hostOf, PROVIDERS, providerOf, type Live, type Part } from "./parts";
import { Dot, isAlert, TONE_COLOR } from "./ui";

type NodeProps = { part: Part; box: Box; data: Live; dim: boolean; onHover: (id: string | null) => void };

/** One part on the canvas. Clients are squares, model providers are circles, the rest are cards. */
export function NodeView({ part: p, box, data, dim, onHover }: NodeProps) {
  const wrap = {
    className: "cc-node absolute",
    style: { left: box.x, top: box.y, width: box.w, height: box.h, opacity: dim ? 0.3 : 1 },
    onMouseEnter: () => onHover(p.id),
    onMouseLeave: () => onHover(null),
    onClick: (e: ReactMouseEvent) => {
      e.stopPropagation();
      data.select(p.id);
    },
  };
  const selected = data.selected === p.id ? "" : undefined;
  let card;
  if (p.kind === "client" || p.kind === "model") card = <SmallNode part={p} box={box} selected={selected} />;
  else if (p.kind === "agent") card = <AgentNode part={p} selected={selected} />;
  else card = <ServiceNode part={p} data={data} selected={selected} />;
  return <div {...wrap}>{card}</div>;
}

type CardProps = { part: Part; selected: "" | undefined };

function SmallNode({ part: p, box, selected }: CardProps & { box: Box }) {
  const alert = isAlert(p.tone);
  const square = p.kind === "client";
  const color = alert ? TONE_COLOR[p.tone] : undefined;
  return (
    <>
      {square && (
        <div className="cc-label">
          <span>{p.name}</span>
        </div>
      )}
      <div className={`cc-card ${square ? "cc-square" : "cc-circle"}`} data-selected={selected}>
        <Icon icon={p.icon} size={square ? 24 : 20} />
        {alert && <i className="cc-glow-dot cc-corner" style={{ "--tone": TONE_COLOR[p.tone] } as CSSProperties} />}
      </div>
      {square ? (
        <div className="cc-caption" style={{ top: box.h + 8, color }}>
          {p.status}
        </div>
      ) : (
        <div className="cc-side">
          <div>{p.name}</div>
          <div style={{ color }}>{p.status}</div>
        </div>
      )}
    </>
  );
}

function AgentNode({ part: p, selected }: CardProps) {
  const a = p.agent!;
  const alert = isAlert(p.tone);
  const model = a.manifest?.model.id ?? PROVIDERS[providerOf(a) ?? ""]?.name ?? "Model unknown until the first run";
  const state = a.status === "running" ? "running" : a.status === "stopped" || a.status === "unknown" ? "idle" : undefined;
  return (
    <div className="cc-card cc-agent flex flex-col p-3.5" data-selected={selected} data-state={state}>
      <div className="flex items-center gap-2.5">
        <span className="cc-avatar">
          <BotIcon size={16} strokeWidth={1.8} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="cc-name truncate">{a.name}</div>
          <div className="cc-sub truncate">{model}</div>
        </div>
      </div>
      <div className="mt-auto flex items-center gap-2 text-[12px]">
        <Dot tone={p.tone} pulse={p.tone === "ice"} />
        <span className="min-w-0 flex-1 truncate" style={{ color: alert ? TONE_COLOR[p.tone] : "var(--cc-label)" }}>
          {p.status}
        </span>
        {a.status === "running" && <span className="shrink-0 font-mono text-[11px] cc-faint">:{a.port}</span>}
      </div>
    </div>
  );
}

/** The Acris server. */
function ServiceNode({ part: p, data, selected }: CardProps & { data: Live }) {
  const alert = isAlert(p.tone);
  const s = data.infra.server;
  let main: string;
  let sub: string;
  if (s.configured) {
    main = s.error ? p.status : count(data.traces.length, "recent trace");
    sub = hostOf(s.url ?? "");
  } else {
    main = "Not set up";
    sub = "Agents send no traces";
  }
  const idle = s.configured ? undefined : "idle";
  return (
    <div className="cc-card cc-service flex flex-col p-3.5" data-selected={selected} data-state={idle}>
      <div className="flex items-center gap-2">
        <span className="cc-ico">
          <Icon icon={p.icon} size={13} />
        </span>
        <span className="cc-name truncate">{p.name}</span>
        {alert && <i className="cc-glow-dot" style={{ "--tone": TONE_COLOR[p.tone] } as CSSProperties} />}
      </div>
      <div className="mt-auto min-w-0">
        <div className="cc-main truncate">{main}</div>
        <div className="cc-sub truncate" style={alert ? { color: TONE_COLOR[p.tone] } : undefined}>
          {sub}
        </div>
      </div>
    </div>
  );
}

export function EmptyAgents({ box, onCreate }: { box: Box; onCreate: () => void }) {
  return (
    <div className="absolute" style={{ left: box.x, top: box.y, width: box.w, height: box.h }}>
      <div className="cc-card cc-agent flex flex-col items-start justify-center gap-2.5 p-4">
        <div className="text-[12.5px] cc-muted">No agents in this workspace yet.</div>
        <button className="cc-btn cc-btn-xs" onClick={onCreate}>
          New agent
        </button>
      </div>
    </div>
  );
}
