/** Small pieces that the board and the detail panel share. */
import { CheckIcon, CopyIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Icon } from "./icon";
import type { Live, Part } from "./parts";
import { TONE_COLOR, type Tone } from "./ui";

/** The top of a detail panel: the state in a few words, then what it means or how to fix it. */
export function Hero({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6">
      <p className="cc-panel-hero">{title}</p>
      {children && <p className="mt-2 text-[12.5px] leading-relaxed cc-muted">{children}</p>}
    </div>
  );
}

export function Stack({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-7">{children}</div>;
}

/** A shell command with a copy button. */
export function Command({ children }: { children: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(children);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <div className="flex items-center gap-2 rounded-lg py-1 pl-3 pr-1" style={{ background: "var(--cc-code)" }}>
      <code className="min-w-0 flex-1 break-all font-mono text-[11px]">{children}</code>
      <button
        className="shrink-0 rounded-md p-1.5 cc-muted hover:bg-[var(--cc-hover)]"
        title={copied ? "Copied" : "Copy"}
        onClick={() => void copy()}
      >
        {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
      </button>
    </div>
  );
}

/** Opens Docker Desktop or OrbStack on macOS. Other systems get the command that starts the service. */
export function StartDocker() {
  const [missing, setMissing] = useState(false);
  if (window.acris.platform !== "darwin") return <Command>sudo systemctl start docker</Command>;
  return (
    <div className="flex flex-col gap-2">
      <button className="cc-btn self-start" onClick={() => void window.acris.startDocker().then((ok) => setMissing(!ok))}>
        Start Docker
      </button>
      {missing && (
        <p className="text-[12px] cc-muted">Docker Desktop and OrbStack are not installed. Install one of them, then start it.</p>
      )}
    </div>
  );
}

export type Row = { key: string; left: string; middle: string; right: string; tone?: Tone; open: () => void };

export function List({ rows, empty }: { rows: Row[]; empty: string }) {
  if (!rows.length) return <div className="mt-3 text-[12px] cc-faint">{empty}</div>;
  return (
    <div className="mt-3 flex flex-col text-[11.5px]">
      {rows.map((r) => (
        <button
          key={r.key}
          className="flex items-center gap-3 rounded-md py-1 text-left hover:bg-[var(--cc-hover)]"
          onClick={(e) => {
            e.stopPropagation();
            r.open();
          }}
        >
          <span className="w-[110px] shrink-0 truncate font-medium">{r.left}</span>
          <span className="min-w-0 flex-1 truncate cc-muted">{r.middle}</span>
          <span className="shrink-0 tabular-nums" style={{ color: r.tone ? TONE_COLOR[r.tone] : "var(--cc-faint)" }}>
            {r.right}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Buttons that open other parts in the panel. */
export function Links({ ids, data, empty }: { ids: string[]; data: Live; empty: string }) {
  const parts = ids.map((id) => data.parts.get(id)).filter((p): p is Part => !!p);
  if (!parts.length) return <div className="text-[12px] cc-faint">{empty}</div>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {parts.map((p) => (
        <button key={p.id} onClick={() => data.select(p.id)} className="cc-btn-ghost cc-btn-xs flex items-center gap-1.5">
          <span className="cc-muted">
            <Icon icon={p.icon} size={12} />
          </span>
          {p.name}
        </button>
      ))}
    </div>
  );
}
