// Places the parts and links of the canvas. It is pure math on the live data, with no React in it.
import { providerOf, type Kind, type Live } from "./parts";
import { curve, type Pt } from "./ui";

export type Box = { x: number; y: number; w: number; h: number; cy: number };
export type EdgeKind = "request" | "model" | "spans";
export type Edge = { id: string; from: string; to: string; kind: EdgeKind; d: string; end: Pt; quiet?: boolean };
type Zone = { id: string; title: string; meta: string; x: number; y: number; w: number; h: number };
export type Scene = { w: number; h: number; boxes: Map<string, Box>; edges: Edge[]; zones: Zone[]; titles: { x: number; title: string }[] };
/** The parts and links around the hovered or selected part. Everything else dims. */
export type Focus = { nodes: Set<string>; edges: Set<string> } | null;

/** Columns read left to right like a request: who asks, the agents, the models they call, the services. */
const COLS = {
  clients: { x: 56, w: 64, gap: 72, title: "Clients" },
  agents: { x: 268, w: 264, gap: 32, title: "Agents" },
  models: { x: 680, w: 248, gap: 44, title: "Models" },
  outside: { x: 1072, w: 236, gap: 30, title: "Services" },
};
type Col = keyof typeof COLS;
const HEIGHT: Record<Kind, number> = { client: 64, server: 96, env: 0, agent: 108, model: 48 };
/** Model providers are circles. Their name sits beside them. */
const CIRCLE = 48;
const WORLD_W = 1380;
const TOP = 170;
/** Where the column titles sit. */
export const TITLE_Y = TOP - 74;
/** The placeholder card that stands in the agents column while there are no agents. */
export const EMPTY_AGENTS = "agents:empty";

export function layout(data: Live): Scene {
  const list = [...data.parts.values()];
  const ids = (kind: Kind) => list.filter((p) => p.kind === kind).map((p) => p.id);
  const agentIds = ids("agent");
  const columns: Record<Col, string[]> = {
    clients: ids("client"),
    agents: agentIds.length ? agentIds : [EMPTY_AGENTS],
    models: ids("model"),
    outside: ["server"],
  };
  const heightOf = (id: string) => (id === EMPTY_AGENTS ? HEIGHT.agent : HEIGHT[data.parts.get(id)!.kind]);
  const colHeight = (col: Col) => columns[col].reduce((sum, id, i) => sum + heightOf(id) + (i ? COLS[col].gap : 0), 0);
  const tallest = Math.max(...(Object.keys(COLS) as Col[]).map(colHeight));
  const middle = TOP + tallest / 2;

  const boxes = new Map<string, Box>();
  const place = (col: Col, top: number) => {
    let y = top;
    for (const id of columns[col]) {
      const h = heightOf(id);
      const kind = data.parts.get(id)?.kind;
      const w = kind === "model" ? CIRCLE : COLS[col].w;
      boxes.set(id, { x: COLS[col].x, y, w, h, cy: y + h / 2 });
      y += h + COLS[col].gap;
    }
  };
  for (const col of Object.keys(COLS) as Col[]) place(col, middle - colHeight(col) / 2);

  const b = (id: string) => boxes.get(id)!;
  const R = (box: Box, dy = 0): Pt => [box.x + box.w, box.cy + dy];
  const L = (box: Box, dy = 0): Pt => [box.x, box.cy + dy];
  const edges: Edge[] = [];
  const link = (id: string, from: string, to: string, kind: EdgeKind, s: Pt, e: Pt, quiet?: boolean) => {
    edges.push({ id, from, to, kind, d: curve(s, e), end: e, quiet });
  };

  const server = b("server");
  const tracing = data.infra.server.configured;
  for (const a of data.infra.agents) {
    const id = `agent:${a.name}`;
    const box = b(id);
    link(`desktop:${a.name}`, "desktop", id, "request", R(b("desktop")), L(box, 8));
    // The app and the CLI both reach every agent. The CLI's links show only while in focus, to keep the canvas calm.
    link(`cli:${a.name}`, "cli", id, "request", R(b("cli")), L(box, -8), true);
    const provider = providerOf(a);
    if (provider) link(`model:${a.name}`, id, `model:${provider}`, "model", R(box, 18), L(b(`model:${provider}`)));
    // Spans cross the models column, so they show only while in focus.
    if (tracing) link(`spans:${a.name}`, id, "server", "spans", R(box, 30), L(server), true);
  }

  const PAD = 24;
  const HEAD = 42;
  const agentBoxes = columns.agents.map(b);
  const top = Math.min(...agentBoxes.map((x) => x.y)) - HEAD;
  const bottom = Math.max(...agentBoxes.map((x) => x.y + x.h)) + PAD;
  // Each environment is a zone around its agents. Only the local Docker exists today.
  const zones = data.infra.environments.map((e) => ({
    id: `env:${e.name}`,
    title: "Docker",
    meta: `${e.name}, ${e.available ? "running" : "not running"}`,
    x: COLS.agents.x - PAD,
    y: top,
    w: COLS.agents.w + PAD * 2,
    h: bottom - top,
  }));
  const titles = (Object.keys(COLS) as Col[])
    .filter((col) => columns[col].length)
    .map((col) => ({ x: COLS[col].x, title: COLS[col].title }));
  // The space below the parts matches the space above the column titles, so the scene centres evenly.
  const h = Math.max(...[...boxes.values()].map((x) => x.y + x.h), bottom) + TITLE_Y;
  return { w: WORLD_W, h, boxes, edges, zones, titles };
}

export function focusOf(scene: Scene, id: string): Focus {
  const nodes = new Set([id]);
  const edges = new Set<string>();
  for (const e of scene.edges) {
    if (e.from !== id && e.to !== id) continue;
    edges.add(e.id);
    nodes.add(e.from).add(e.to);
  }
  return { nodes, edges };
}
