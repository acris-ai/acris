// The canvas view of the command center: the parts and how requests flow between them.
import { ContainerIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { EMPTY_AGENTS, focusOf, layout, TITLE_Y, type EdgeKind, type Focus, type Scene } from "./canvas-layout";
import { EmptyAgents, NodeView } from "./canvas-node";
import { PANEL_W } from "./panel";
import type { Live } from "./parts";
import { ZoomControls } from "./ui";

export function CanvasView({ data, panelOpen }: { data: Live; panelOpen: boolean }) {
  // The data is new on every poll, so the scene is rebuilt on every render.
  const scene = layout(data);
  const [hover, setHover] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [fit, setFit] = useState(1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const focusId = hover ?? data.selected;
  const focus = focusId ? focusOf(scene, focusId) : null;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setFit(Math.min(1, Math.max(0.55, (el.clientWidth - 24) / scene.w))));
    observer.observe(el);
    return () => observer.disconnect();
  }, [scene.w]);

  const z = zoom ?? fit;
  return (
    <>
      <div ref={scrollRef} className="cc-dots cc-scroll absolute inset-0 overflow-auto" onClick={() => data.select(null)}>
        {/* m-auto centres the scene while it is smaller than the view, and lets it scroll when it is larger. */}
        <div className="flex min-h-full min-w-full">
          <div className="relative m-auto shrink-0" style={{ width: scene.w * z, height: scene.h * z }}>
            <div className="absolute left-0 top-0 origin-top-left" style={{ width: scene.w, height: scene.h, transform: `scale(${z})` }}>
              {scene.zones.map((zone) => (
                <div key={zone.id} className="cc-zone absolute" style={{ left: zone.x, top: zone.y, width: zone.w, height: zone.h }}>
                  <button
                    className="cc-zone-label pointer-events-auto"
                    onClick={(e) => {
                      e.stopPropagation();
                      data.select(zone.id);
                    }}
                  >
                    <ContainerIcon size={14} strokeWidth={1.8} />
                    <span>{zone.title}</span>
                    <span className="cc-faint">{zone.meta}</span>
                  </button>
                </div>
              ))}
              {scene.titles.map((t) => (
                <div key={t.title} className="cc-col-title absolute" style={{ left: t.x, top: TITLE_Y }}>
                  {t.title}
                </div>
              ))}
              <svg width={scene.w} height={scene.h} className="pointer-events-none absolute inset-0 overflow-visible">
                <Edges scene={scene} focus={focus} />
              </svg>
              {[...data.parts.values()].map((p) => {
                const box = scene.boxes.get(p.id);
                if (!box) return null;
                return <NodeView key={p.id} part={p} box={box} data={data} dim={!!focus && !focus.nodes.has(p.id)} onHover={setHover} />;
              })}
              {scene.boxes.has(EMPTY_AGENTS) && <EmptyAgents box={scene.boxes.get(EMPTY_AGENTS)!} onCreate={data.newAgent} />}
            </div>
          </div>
        </div>
      </div>
      <ZoomControls
        zoom={z}
        right={panelOpen ? PANEL_W + 32 : 16}
        onZoom={(v) => setZoom(v === null ? null : Math.min(1.4, Math.max(0.4, v)))}
      />
    </>
  );
}

const EDGE_DASH: Partial<Record<EdgeKind, string>> = { spans: "1 4", model: "1 4" };

function Edges({ scene, focus }: { scene: Scene; focus: Focus }) {
  return (
    <g fill="none" strokeLinecap="round">
      {scene.edges.map((e) => {
        const lit = !!focus?.edges.has(e.id);
        const opacity = lit ? 1 : e.quiet ? 0 : focus ? 0.25 : 1;
        const stroke = lit ? "var(--cc-edge-lit)" : "var(--cc-edge)";
        return (
          <g key={e.id} className="cc-fade" opacity={opacity}>
            <path d={e.d} stroke={stroke} strokeWidth={lit ? 1.3 : 1} strokeDasharray={EDGE_DASH[e.kind]} />
            {!EDGE_DASH[e.kind] && (
              <circle
                cx={e.end[0]}
                cy={e.end[1]}
                r={2.5}
                fill="var(--cc-ground)"
                stroke={lit ? "var(--cc-edge-lit)" : "var(--cc-handle)"}
              />
            )}
          </g>
        );
      })}
    </g>
  );
}
