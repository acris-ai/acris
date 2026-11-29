// Turns the workspace snapshot from GET /api/infra into the parts both views draw, each with its state.
import { BotIcon, ContainerIcon, CpuIcon, MonitorIcon, ServerIcon, SquareTerminalIcon, type LucideIcon } from "lucide-react";
import type { Agent, Infra, TraceSummary } from "@/lib/api";
import { isAlert, type Alert, type Tone } from "./ui";

export type Kind = "client" | "server" | "env" | "agent" | "model";

/** One thing on the canvas and the board. The id is `<kind>:<name>`, or a fixed name for single parts. */
export type Part = {
  id: string;
  kind: Kind;
  name: string;
  icon: LucideIcon | string;
  tone: Tone;
  status: string;
  agent?: Agent;
};

/** Everything the views and the panel share. */
export type Live = {
  infra: Infra;
  parts: Map<string, Part>;
  traces: TraceSummary[];
  select: (id: string | null) => void;
  selected: string | null;
  newAgent: () => void;
};

export const PROVIDERS: Record<string, { name: string; envKey: string }> = {
  anthropic: { name: "Anthropic", envKey: "ANTHROPIC_API_KEY" },
  openai: { name: "OpenAI", envKey: "OPENAI_API_KEY" },
};

/** The AI SDK names a provider like "anthropic.messages". Before the first run, the agent's env vars tell. */
export function providerOf(a: Agent): string | null {
  if (a.manifest) return a.manifest.model.provider.split(".")[0];
  return Object.keys(PROVIDERS).find((p) => a.env.includes(PROVIDERS[p].envKey)) ?? null;
}

export function partsOf(infra: Infra): Map<string, Part> {
  const parts: Part[] = [
    {
      id: "cli",
      kind: "client",
      name: "acris CLI",
      icon: SquareTerminalIcon,
      tone: "fg",
      status: infra.cli.onPath ? "On PATH" : "Not on PATH",
    },
    { id: "desktop", kind: "client", name: "Desktop app", icon: MonitorIcon, tone: "fg", status: "This app" },
    { id: "server", kind: "server", name: "Acris server", icon: ServerIcon, ...serverState(infra.server) },
  ];
  for (const e of infra.environments) {
    parts.push({
      id: `env:${e.name}`,
      kind: "env",
      name: "Docker",
      icon: ContainerIcon,
      tone: e.available ? "ok" : "red",
      status: e.available ? "Running" : "Not running",
    });
  }
  for (const a of infra.agents) {
    parts.push({ id: `agent:${a.name}`, kind: "agent", name: a.name, icon: BotIcon, agent: a, ...agentState(a) });
  }
  // Each agent has its own key, so a missing key shows on that agent, not on the provider.
  const providers = new Set(infra.agents.map(providerOf).filter((p): p is string => !!p));
  for (const p of providers) {
    parts.push({
      id: `model:${p}`,
      kind: "model",
      name: PROVIDERS[p]?.name ?? p,
      icon: PROVIDERS[p] ? p : CpuIcon,
      tone: "ok",
      status: "Hosted",
    });
  }
  return new Map(parts.map((p) => [p.id, p]));
}

function agentState(a: Agent): { tone: Tone; status: string } {
  if (a.status === "error") return { tone: "red", status: "Exited with an error" };
  if (a.status === "unhealthy") return { tone: "red", status: "Unhealthy" };
  if (a.missingEnv.length) return { tone: "warn", status: `Missing ${a.missingEnv.join(", ")}` };
  if (a.status === "running")
    return { tone: "ok", status: a.mode === "dev" ? "Running the working copy" : `Running ${shortVersion(a.runningVersion)}` };
  if (a.status === "building") return { tone: "ice", status: "Building" };
  if (a.status === "starting") return { tone: "ice", status: "Starting" };
  if (a.status === "unknown") return { tone: "muted", status: "Docker is not running" };
  return { tone: "muted", status: "Stopped" };
}

function serverState(s: Infra["server"]): { tone: Tone; status: string } {
  if (!s.configured) return { tone: "muted", status: "Not set up" };
  if (!s.running) return { tone: "warn", status: "Not reachable" };
  if (s.error) return { tone: "warn", status: "Cannot read traces" };
  return { tone: "ok", status: "Connected" };
}

export function alertsOf({ infra, parts }: Live): Alert[] {
  const alerts: Alert[] = [];
  const add = (id: string, title: string, detail: string) => {
    const p = parts.get(id)!;
    alerts.push({ id, tone: p.tone, node: id, title, detail });
  };
  for (const e of infra.environments) {
    if (!e.available) add(`env:${e.name}`, "Docker is not running", "Start Docker to build and run agents");
  }
  for (const a of infra.agents) {
    const p = parts.get(`agent:${a.name}`)!;
    if (isAlert(p.tone)) add(p.id, `${a.name}: ${p.status}`, a.missingEnv.length ? `Add it to ${a.name}/.env` : "Open its logs");
  }
  if (infra.server.error) add("server", `Acris server: ${parts.get("server")!.status}`, "Fix it in Settings");
  return alerts;
}

/** A CLI command that runs in this workspace from any folder. */
export function inWorkspace(command: string, workspace: string): string {
  return `${command} --workspace ${/\s/.test(workspace) ? JSON.stringify(workspace) : workspace}`;
}

export const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
export const folderName = (path: string) => path.split("/").filter(Boolean).pop() ?? path;
const shortVersion = (v: string | null) => (v ?? "").split("-")[0];

export function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
