/**
 * The command center on real data. It shows what runs on this computer: the agents in Docker, the model
 * providers they call, and the team's Acris server when one is set.
 * Every part is found through GET /api/infra, which `acris status` prints too.
 * The canvas shows how the parts connect. The board shows the state of each part.
 * The switch in the top bar shows the demo platform from ../command-center.tsx instead.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { readFlag, writeFlag } from "@/lib/storage";
import { DemoCommandCenter } from "../command-center";
import { NewAgentDialog } from "../new-agent-dialog";
import { BoardView } from "./board";
import { CanvasView } from "./canvas";
import { Panel } from "./panel";
import { alertsOf, partsOf, type Live } from "./parts";
import { CSS, SANS } from "./styles";
import { TopBar } from "./top-bar";
import type { Mode } from "./ui";

const DEMO_KEY = "acris.command-center.demo";

/** The command center. It shows this computer's agents, or the demo platform while the demo switch is on. */
export function CommandCenterPage({ view }: { view: Mode }) {
  const navigate = useNavigate();
  const [demo, setDemo] = useState(() => readFlag(DEMO_KEY));
  const showDemo = (on: boolean) => {
    setDemo(on);
    writeFlag(DEMO_KEY, on);
  };
  const onView = (v: Mode) => void navigate({ to: v === "board" ? "/" : "/command" });
  if (demo) return <DemoCommandCenter mode={view} onMode={onView} onLive={() => showDemo(false)} />;
  return <LiveCommandCenter view={view} onDemo={() => showDemo(true)} />;
}

function LiveCommandCenter({ view, onDemo }: { view: Mode; onDemo: () => void }) {
  // The poll every 2 s is the retry, so a failure shows at once.
  const infra = useQuery({
    queryKey: ["infra"],
    queryFn: api.infra,
    refetchInterval: 2000,
    refetchIntervalInBackground: true,
    retry: false,
  });
  const server = infra.data?.server;
  // Traces live on the team's server, so they load only while it answers.
  const serverUp = !!server?.running && !server.error;
  const traces = useQuery({ queryKey: ["traces"], queryFn: () => api.traces(), refetchInterval: 5000, enabled: serverUp });
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!infra.data) {
    return (
      <Frame view={view}>
        <div className="grid h-full place-items-center text-[13px] cc-muted">
          {infra.isError ? infra.error.message : "Looking for agents…"}
        </div>
      </Frame>
    );
  }

  const data: Live = {
    infra: infra.data,
    parts: partsOf(infra.data),
    traces: serverUp ? (traces.data ?? []) : [],
    select: setSelected,
    selected,
    newAgent: () => setCreating(true),
  };
  const alerts = alertsOf(data);
  const part = selected ? data.parts.get(selected) : undefined;

  return (
    <Frame view={view}>
      <div className="absolute inset-0">
        {view === "canvas" ? <CanvasView data={data} panelOpen={!!part} /> : <BoardView data={data} alerts={alerts} panelOpen={!!part} />}
      </div>
      <TopBar data={data} onDemo={onDemo} alerts={alerts} />
      <AnimatePresence>{part && <Panel key={part.id} part={part} data={data} />}</AnimatePresence>
      <NewAgentDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(agent) => {
          void queryClient.invalidateQueries({ queryKey: ["infra"] });
          setSelected(`agent:${agent.name}`);
        }}
      />
    </Frame>
  );
}

function Frame({ view, children }: { view: Mode; children: ReactNode }) {
  return (
    <div className="cc-root relative h-full w-full overflow-hidden" style={{ fontFamily: SANS }}>
      <style>{CSS}</style>
      <div className="cc-ambient pointer-events-none absolute inset-0" data-mode={view} />
      {children}
    </div>
  );
}
