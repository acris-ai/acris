// The detail panel that opens beside both views. It picks the detail view that fits the selected part.
import { Maximize2Icon, Minimize2Icon, XIcon } from "lucide-react";
import { motion } from "motion/react";
import { useState } from "react";
import { AgentDetail } from "./details/agent";
import { ClientDetail } from "./details/client";
import { EnvDetail } from "./details/environment";
import { ModelDetail } from "./details/model-provider";
import { ServerDetail } from "./details/server";
import { Icon } from "./icon";
import type { Kind, Live, Part } from "./parts";

/** The panel's width. The views leave this much room on the right while it is open. */
export const PANEL_W = 440;

const KIND_LABEL: Record<Kind, string> = {
  client: "Client",
  server: "Service",
  env: "Environment",
  agent: "Agent",
  model: "Model provider",
};

/** The detail panel for the selected part. Both views open it. An agent's panel can expand over the view. */
export function Panel({ part: p, data }: { part: Part; data: Live }) {
  const [expanded, setExpanded] = useState(false);
  const button = "rounded-full p-1.5 transition-colors hover:bg-[var(--cc-hover)]";
  return (
    <motion.aside
      layout
      initial={{ x: 24, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 24, opacity: 0 }}
      transition={{ type: "spring", stiffness: 420, damping: 38 }}
      className="cc-panel absolute bottom-4 right-4 top-16 z-40 flex flex-col overflow-hidden"
      style={expanded ? { left: 16 } : { width: PANEL_W }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center gap-2 px-5 pt-4 text-[12px]">
        <span className="cc-muted">
          <Icon icon={p.icon} size={13} />
        </span>
        <span className="font-medium" style={{ color: "var(--cc-label)" }}>
          {p.name}
        </span>
        <span className="ml-auto truncate cc-quiet">{KIND_LABEL[p.kind]}</span>
        {p.kind === "agent" && (
          <button onClick={() => setExpanded(!expanded)} className={button} title={expanded ? "Collapse" : "Expand"}>
            {expanded ? <Minimize2Icon className="size-3.5 cc-muted" /> : <Maximize2Icon className="size-3.5 cc-muted" />}
          </button>
        )}
        <button onClick={() => data.select(null)} className={`-mr-2 ${button}`} title="Close">
          <XIcon className="size-3.5 cc-muted" />
        </button>
      </div>
      {p.kind === "agent" ? (
        // The agent's tabs scroll on their own, so chat and logs can fill the height.
        <div className="flex min-h-0 flex-1 flex-col">
          <AgentDetail part={p} data={data} />
        </div>
      ) : (
        <PartDetail part={p} data={data} />
      )}
    </motion.aside>
  );
}

function PartDetail({ part: p, data }: { part: Part; data: Live }) {
  return (
    <div className="cc-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-1">
      {p.kind === "server" && <ServerDetail part={p} data={data} />}
      {p.kind === "env" && <EnvDetail part={p} data={data} />}
      {p.kind === "client" && <ClientDetail part={p} data={data} />}
      {p.kind === "model" && <ModelDetail part={p} data={data} />}
    </div>
  );
}
