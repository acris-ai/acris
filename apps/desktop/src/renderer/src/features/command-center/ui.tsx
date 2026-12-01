/** The design pieces that the live command center and the demo share. */
import { ArrowUpRightIcon, ChevronDownIcon, MinusIcon, PlusIcon, ScanIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState, type CSSProperties, type ReactNode } from "react";

/** The two views of the command center. */
export type Mode = "canvas" | "board";

export type Tone = "fg" | "ok" | "warn" | "red" | "ice" | "muted";

/** Something that needs attention. `node` is the id of the part it points to. */
export type Alert = { id: string; tone: Tone; node: string; title: string; detail: string };

export const TONE_COLOR: Record<Tone, string> = {
  fg: "var(--cc-fg)",
  ok: "var(--cc-ok)",
  warn: "var(--cc-warn)",
  red: "var(--cc-red)",
  ice: "var(--cc-ice)",
  muted: "var(--cc-muted)",
};

export const isAlert = (tone: Tone) => tone === "red" || tone === "warn";

export type Pt = [number, number];

/** A soft S-curve that leaves and enters horizontally, in either direction. */
export function curve([sx, sy]: Pt, [ex, ey]: Pt) {
  const dx = (ex - sx) * 0.5;
  return `M${sx} ${sy} C${sx + dx} ${sy} ${ex - dx} ${ey} ${ex} ${ey}`;
}

/** Shows the demo platform instead of this computer's agents. */
export function DemoSwitch({ on, onToggle }: { on?: boolean; onToggle: () => void }) {
  return (
    <button
      role="switch"
      aria-checked={!!on}
      className="no-drag cc-float flex h-10 items-center gap-2.5 px-4 text-[12.5px] font-medium"
      title={on ? "Show this computer's agents" : "Show a demo platform on Kubernetes"}
      onClick={onToggle}
    >
      <span className="cc-switch" data-on={on ? "" : undefined}>
        <i />
      </span>
      Demo data
    </button>
  );
}

export function Segmented<T extends string>({
  id,
  value,
  options,
  onChange,
}: {
  id: string;
  value: T;
  options: [T, ReactNode][];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex items-center gap-0.5">
      {options.map(([v, label]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          className="relative h-7 whitespace-nowrap rounded-full px-3 text-[12.5px] font-medium transition-colors"
          style={{ color: v === value ? "var(--cc-fg)" : "var(--cc-muted)" }}
        >
          {v === value && (
            <motion.span
              layoutId={`cc-seg-${id}`}
              className="cc-seg-on absolute inset-0 rounded-full"
              transition={{ type: "spring", stiffness: 520, damping: 42 }}
            />
          )}
          <span className="relative">{label}</span>
        </button>
      ))}
    </div>
  );
}

export function Stat({ value, label, tone }: { value: string; label: string; tone?: Tone }) {
  return (
    <span className="whitespace-nowrap cc-muted">
      <b className="font-medium tabular-nums" style={{ color: tone ? TONE_COLOR[tone] : "var(--cc-fg)" }}>
        {value}
      </b>{" "}
      {label}
    </span>
  );
}

export function AttentionMenu<A extends Alert>({ alerts, onOpen }: { alerts: A[]; onOpen: (a: A) => void }) {
  const [open, setOpen] = useState(false);
  if (!alerts.length) {
    return <span className="no-drag cc-float flex h-10 items-center gap-2 px-4 text-[12.5px] cc-muted">All healthy</span>;
  }
  const tone: Tone = alerts.some((a) => a.tone === "red") ? "red" : "warn";
  return (
    <div className="no-drag relative">
      <button
        onClick={() => setOpen(!open)}
        className="cc-float flex h-10 items-center gap-2 whitespace-nowrap pl-3.5 pr-3 text-[12.5px] font-medium"
      >
        <i className="cc-glow-dot cc-blink" style={{ "--tone": TONE_COLOR[tone] } as CSSProperties} />
        {alerts.length} {alerts.length === 1 ? "needs" : "need"} attention
        <ChevronDownIcon className={`size-3.5 cc-faint transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.16, ease: "easeOut" }}
              className="cc-panel absolute right-0 top-full z-50 mt-2 w-[340px] origin-top-right p-1.5"
            >
              {alerts.map((a) => (
                <button
                  key={a.id}
                  onClick={() => {
                    setOpen(false);
                    onOpen(a);
                  }}
                  className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-[var(--cc-hover)]"
                >
                  <i className="cc-glow-dot mt-[6px]" style={{ "--tone": TONE_COLOR[a.tone] } as CSSProperties} />
                  <span className="min-w-0">
                    <span className="block truncate text-[12.5px] font-medium">{a.title}</span>
                    <span className="block truncate text-[11.5px] cc-quiet">{a.detail}</span>
                  </span>
                </button>
              ))}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

export function ZoomControls({ zoom, right, onZoom }: { zoom: number; right: number; onZoom: (v: number | null) => void }) {
  return (
    <div
      className="cc-float absolute bottom-4 flex h-10 items-center px-1 text-[11.5px] transition-[right] duration-300"
      style={{ right }}
      onClick={(e) => e.stopPropagation()}
    >
      <button className="rounded-full p-2 transition-colors hover:bg-[var(--cc-hover)]" onClick={() => onZoom(zoom - 0.1)} title="Zoom out">
        <MinusIcon className="size-3.5" />
      </button>
      <span className="w-10 text-center font-medium tabular-nums cc-muted">{Math.round(zoom * 100)}%</span>
      <button className="rounded-full p-2 transition-colors hover:bg-[var(--cc-hover)]" onClick={() => onZoom(zoom + 0.1)} title="Zoom in">
        <PlusIcon className="size-3.5" />
      </button>
      <span className="mx-1 h-4 w-px" style={{ background: "var(--cc-line)" }} />
      <button className="rounded-full p-2 transition-colors hover:bg-[var(--cc-hover)]" onClick={() => onZoom(null)} title="Fit to width">
        <ScanIcon className="size-3.5" />
      </button>
    </div>
  );
}

export function Tile({
  id,
  title,
  sub,
  status,
  art,
  span,
  rows,
  hot,
  selected,
  onSelect,
  children,
}: {
  id: string;
  title?: string;
  sub?: string;
  status?: ReactNode;
  art?: ReactNode;
  span?: number;
  rows?: number;
  hot?: boolean;
  selected?: boolean;
  onSelect: ((id: string) => void) | (() => void);
  children?: ReactNode;
}) {
  const open = () => (id ? (onSelect as (id: string) => void)(id) : (onSelect as () => void)());
  return (
    <div
      role="button"
      tabIndex={0}
      className={`cc-tile ${hot ? "cc-tile-hot" : ""}`}
      data-selected={selected ? "" : undefined}
      style={{ gridColumn: span ? `span ${span}` : undefined, gridRow: rows ? `span ${rows}` : undefined }}
      onClick={(e) => {
        e.stopPropagation();
        open();
      }}
      onKeyDown={(e) => e.key === "Enter" && open()}
    >
      {title && <div className="cc-tile-title">{title}</div>}
      {sub && <div className="cc-tile-sub">{sub}</div>}
      <ArrowUpRightIcon className="cc-tile-open" />
      {children}
      {(status || art) && (
        <div className="cc-tile-foot">
          <div className="cc-tile-status">{status}</div>
          {art && <div className="cc-tile-art">{art}</div>}
        </div>
      )}
    </div>
  );
}

export function StatusText({ tone, text }: { tone: Tone; text: string }) {
  const alert = isAlert(tone);
  return (
    <>
      <i
        className="cc-glow-dot"
        data-calm={alert ? undefined : ""}
        style={alert ? ({ "--tone": TONE_COLOR[tone] } as CSSProperties) : undefined}
      />
      <span className="truncate" style={alert ? { color: TONE_COLOR[tone] } : undefined}>
        {text}
      </span>
    </>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2.5 text-[12px] font-medium cc-quiet">{title}</h3>
      {children}
    </section>
  );
}

export function Fields({ fields }: { fields: [string, string][] }) {
  return (
    <div className="flex flex-col">
      {fields.map(([k, v]) => (
        <div key={k} className="flex gap-3 border-b py-2 text-[12px] last:border-0" style={{ borderColor: "var(--cc-line)" }}>
          <span className="w-[38%] shrink-0 cc-muted">{k}</span>
          <span className="min-w-0 break-words font-mono text-[11px]">{v}</span>
        </div>
      ))}
    </div>
  );
}

export function Dot({ tone, pulse }: { tone: Tone; pulse?: boolean }) {
  return (
    <i
      className={`cc-glow-dot ${pulse ? "cc-blink" : ""}`}
      data-calm={isAlert(tone) ? undefined : ""}
      style={{ "--tone": TONE_COLOR[tone] } as CSSProperties}
    />
  );
}
