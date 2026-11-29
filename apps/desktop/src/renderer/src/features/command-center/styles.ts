/** The command center's look. The live page and the demo use the same tokens and classes. */
import "@fontsource-variable/inter/opsz.css";

export const SANS = '"Inter Variable", Inter, -apple-system, system-ui, sans-serif';

// Both views share these tokens. Colour marks trouble only: healthy things stay neutral.
export const CSS = `
.cc-root {
  --cc-ground: #f4f4f2; --cc-dot: rgba(23,23,23,.1);
  --cc-surface: #ffffff; --cc-surface-2: #fafaf9; --cc-raised: #f3f3f1;
  --cc-sunk: rgba(23,23,23,.045); --cc-code: rgba(23,23,23,.045); --cc-hover: rgba(23,23,23,.05); --cc-track: rgba(23,23,23,.08);
  --cc-line: rgba(23,23,23,.09); --cc-line-strong: rgba(23,23,23,.2);
  --cc-fg: #161616; --cc-label: #3a3a3a; --cc-muted: #666666; --cc-quiet: #7b7b7b; --cc-faint: #a6a6a6;
  --cc-ok: #2f855a; --cc-warn: #b0680f; --cc-red: #d9473a; --cc-ice: #4b5fc4;
  --cc-rep: rgba(23,23,23,.32);
  --cc-edge: rgba(23,23,23,.17); --cc-edge-token: rgba(23,23,23,.3); --cc-edge-lit: rgba(23,23,23,.62); --cc-handle: rgba(23,23,23,.36);
  --cc-float: rgba(255,255,255,.84); --cc-panel: rgba(255,255,255,.92);
  --cc-highlight: inset 0 1px 0 #fff;
  --cc-shadow: 0 1px 2px rgba(23,23,23,.05), 0 12px 28px -16px rgba(23,23,23,.22);
  --cc-ambient: rgba(118,148,160,.2); --cc-hot: rgba(224,138,11,.16); --cc-ghost: rgba(23,23,23,.08);
  --cc-cover-a: #c9d0ce; --cc-cover-b: #8f9a98; --cc-cover-bad-a: #f19a8b; --cc-cover-bad-b: #c0463b;
  --cc-cover-shadow: -2px 0 6px rgba(23,23,23,.14); --cc-glyph: #ebebe9;
  --cc-btn: #161616; --cc-btn-fg: #ffffff;
  --cc-zone: rgba(23,23,23,.03); --cc-zone-line: rgba(23,23,23,.09);
  --cc-sentry: #362d59; --cc-ring-track: rgba(23,23,23,.14);
  color: var(--cc-fg);
  background: var(--cc-ground);
  font-feature-settings: "cv11", "ss03";
  -webkit-font-smoothing: antialiased;
}
.dark .cc-root {
  --cc-ground: #000000; --cc-dot: rgba(255,255,255,.085);
  --cc-surface: #1c1c1c; --cc-surface-2: #151515; --cc-raised: #222222;
  --cc-sunk: rgba(255,255,255,.04); --cc-code: rgba(255,255,255,.035); --cc-hover: rgba(255,255,255,.07); --cc-track: rgba(255,255,255,.08);
  --cc-line: rgba(255,255,255,.1); --cc-line-strong: rgba(255,255,255,.22);
  --cc-fg: #ededed; --cc-label: #d4d4d4; --cc-muted: #9a9a9a; --cc-quiet: #828282; --cc-faint: #636363;
  --cc-ok: #86c9a1; --cc-warn: #f0b45b; --cc-red: #ff6b5e; --cc-ice: #a3b3f5;
  --cc-rep: rgba(255,255,255,.42);
  --cc-edge: rgba(255,255,255,.16); --cc-edge-token: rgba(255,255,255,.3); --cc-edge-lit: rgba(255,255,255,.58); --cc-handle: rgba(255,255,255,.4);
  --cc-float: rgba(20,20,20,.84); --cc-panel: rgba(15,15,15,.92);
  --cc-highlight: inset 0 1px 0 rgba(255,255,255,.06);
  --cc-shadow: 0 1px 2px rgba(0,0,0,.5), 0 18px 40px -18px rgba(0,0,0,.95);
  --cc-ambient: rgba(140,166,172,.14); --cc-hot: rgba(224,150,40,.26); --cc-ghost: rgba(255,255,255,.07);
  --cc-cover-a: #6c7674; --cc-cover-b: #262b2a; --cc-cover-bad-a: #d96c5d; --cc-cover-bad-b: #5a221d;
  --cc-cover-shadow: -3px 0 8px rgba(0,0,0,.55); --cc-glyph: #232626;
  --cc-btn: #ededed; --cc-btn-fg: #000000;
  --cc-zone: rgba(255,255,255,.028); --cc-zone-line: rgba(255,255,255,.1);
  --cc-sentry: var(--cc-fg); --cc-ring-track: rgba(255,255,255,.2);
}
.cc-muted { color: var(--cc-muted); }
.cc-quiet { color: var(--cc-quiet); }
.cc-faint { color: var(--cc-faint); }
.cc-scroll { scrollbar-width: thin; scrollbar-color: var(--cc-line-strong) transparent; }
.cc-fade { transition: opacity .3s ease; }

/* One cool light from above. The board turns it up. */
.cc-ambient { background: radial-gradient(70% 55% at 42% -16%, var(--cc-ambient), transparent 70%); opacity: .6; transition: opacity .5s ease; }
.cc-ambient[data-mode="board"] { opacity: 1; }
.cc-dots { background-image: radial-gradient(circle, var(--cc-dot) 1px, transparent 1.3px); background-size: 20px 20px; background-attachment: local; }

.cc-float {
  border-radius: 999px; background: var(--cc-float); border: 1px solid var(--cc-line);
  -webkit-backdrop-filter: blur(16px) saturate(1.4); backdrop-filter: blur(16px) saturate(1.4);
  box-shadow: var(--cc-shadow);
}
.cc-panel {
  border-radius: 18px; background: var(--cc-panel); border: 1px solid var(--cc-line);
  -webkit-backdrop-filter: blur(20px) saturate(1.4); backdrop-filter: blur(20px) saturate(1.4);
  box-shadow: var(--cc-highlight), var(--cc-shadow);
}
.cc-seg-on { background: var(--cc-hover); box-shadow: inset 0 0 0 1px var(--cc-line); }
.cc-seg-track { padding: 3px; border-radius: 999px; background: var(--cc-sunk); }
.cc-seg-track > div > button { flex: 1; }
.cc-mark { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 999px; background: var(--cc-fg); color: var(--cc-ground); font-weight: 700; font-size: 12px; }

.cc-glow-dot { display: inline-block; flex-shrink: 0; width: 6px; height: 6px; border-radius: 999px; background: var(--tone, var(--cc-quiet)); box-shadow: 0 0 10px var(--tone, transparent); }
.cc-glow-dot[data-calm] { box-shadow: none; }
.cc-switch { position: relative; width: 30px; height: 18px; border-radius: 999px; background: var(--cc-line-strong); transition: background .2s ease; }
.cc-switch > i { position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 999px; background: #ffffff; box-shadow: 0 1px 2px rgba(0,0,0,.3); transition: transform .2s ease; }
.cc-switch[data-on] { background: var(--cc-warn); }
.cc-switch[data-on] > i { transform: translateX(12px); }
.cc-btn, .cc-btn-ghost {
  height: 32px; padding: 0 15px; border-radius: 999px; font-size: 12.5px; font-weight: 500; white-space: nowrap;
  transition: transform .15s ease, background .2s ease, opacity .2s ease;
}
.cc-btn { background: var(--cc-btn); color: var(--cc-btn-fg); }
.cc-btn-ghost { background: var(--cc-sunk); color: var(--cc-fg); box-shadow: inset 0 0 0 1px var(--cc-line); }
.cc-btn-ghost:hover { background: var(--cc-hover); }
.cc-btn:active, .cc-btn-ghost:active { transform: scale(.97); }
.cc-btn:disabled { opacity: .5; cursor: default; transform: none; }
.cc-btn-xs { height: 22px; padding: 0 10px; font-size: 11.5px; }

/* Canvas */
.cc-col-title { font-size: 12px; font-weight: 500; color: var(--cc-label); white-space: nowrap; }
.cc-node { cursor: pointer; transition: opacity .3s ease; }
.cc-node:hover { z-index: 20; }
.cc-label { position: absolute; left: 1px; right: 1px; top: -21px; display: flex; justify-content: space-between; gap: 10px; font-size: 11.5px; color: var(--cc-label); white-space: nowrap; pointer-events: none; }
.cc-label span + span { color: var(--cc-faint); }
.cc-card {
  position: relative; z-index: 1; height: 100%; border-radius: 12px;
  background: linear-gradient(180deg, var(--cc-surface), var(--cc-surface-2));
  border: 1px solid var(--cc-line); box-shadow: var(--cc-highlight), var(--cc-shadow);
  transition: border-color .2s ease, box-shadow .2s ease;
}
.cc-node:hover .cc-card { border-color: var(--cc-line-strong); }
.cc-card[data-selected] { border-color: var(--cc-edge-lit); box-shadow: var(--cc-highlight), 0 0 0 4px var(--cc-sunk), var(--cc-shadow); }
.cc-name { font-size: 13.5px; font-weight: 600; letter-spacing: -.01em; }
.cc-ico { display: grid; flex-shrink: 0; place-items: center; width: 22px; height: 22px; border-radius: 6px; background: var(--cc-sunk); color: var(--cc-label); box-shadow: inset 0 0 0 1px var(--cc-line); }
.cc-ico-lg { width: 32px; height: 32px; border-radius: 999px; }
.cc-avatar { display: grid; flex-shrink: 0; place-items: center; width: 34px; height: 34px; border-radius: 10px; background: var(--cc-sunk); color: var(--cc-fg); box-shadow: inset 0 0 0 1px var(--cc-line); }

/* Shapes. Entry points are squares, vendors are circles, agents are soft cards with replica layers. */
.cc-square, .cc-circle { display: grid; place-items: center; border-radius: 14px; }
.cc-circle { border-radius: 999px; }
.cc-circle .cc-corner { top: 2px; right: 2px; }
.cc-side { position: absolute; left: calc(100% + 12px); top: 50%; transform: translateY(-50%); white-space: nowrap; font-size: 11.5px; line-height: 16px; color: var(--cc-label); pointer-events: none; }
.cc-side div + div { font-size: 11px; color: var(--cc-quiet); }
.cc-agent { border-radius: 16px; }
/* A stopped agent or a service that is not set up fades back. A running agent keeps a ring around its dot. */
.cc-card[data-state="idle"] { border-style: dashed; background: transparent; box-shadow: none; }
.cc-card[data-state="idle"] > * { opacity: .55; }
.cc-agent[data-state="running"] .cc-glow-dot { box-shadow: 0 0 0 3px color-mix(in srgb, var(--tone) 25%, transparent); }
.cc-service { border-radius: 8px; }
.cc-capsule { border-radius: 999px; }
.cc-store { border-radius: 10px; overflow: hidden; }
.cc-store-well { display: grid; flex-shrink: 0; place-items: center; width: 54px; background: var(--cc-sunk); border-right: 1px solid var(--cc-line); color: var(--cc-label); }
.cc-group { border-radius: 14px; }
.cc-toggle { display: grid; place-items: center; width: 22px; height: 22px; margin: -3px -4px -3px 0; border-radius: 7px; color: var(--cc-muted); transition: background .2s ease; }
.cc-toggle:hover { background: var(--cc-hover); color: var(--cc-fg); }
.cc-pipe { display: flex; align-items: center; margin-bottom: 9px; }
.cc-pipe-step { height: 24px; padding: 0 9px; border-radius: 999px; background: var(--cc-sunk); box-shadow: inset 0 0 0 1px var(--cc-line); font-size: 11.5px; line-height: 24px; color: var(--cc-label); white-space: nowrap; }
.cc-pipe-link { flex: 1; min-width: 6px; height: 1px; background: var(--cc-edge); }
.cc-avatar { position: relative; }
.cc-avatar-badge { position: absolute; right: -4px; bottom: -4px; display: grid; place-items: center; width: 15px; height: 15px; border-radius: 5px; background: var(--cc-surface); box-shadow: 0 0 0 1px var(--cc-line-strong); }
.cc-runtime { display: inline-flex; flex-shrink: 0; align-items: center; gap: 4px; font-size: 11px; color: var(--cc-quiet); white-space: nowrap; }
.cc-step { position: relative; display: flex; align-items: center; gap: 10px; height: 38px; }
.cc-step + .cc-step::before { content: ""; position: absolute; left: 10.5px; top: -8px; width: 1px; height: 16px; background: var(--cc-edge); }
.cc-ring { position: relative; display: grid; flex-shrink: 0; place-items: center; font-weight: 600; font-variant-numeric: tabular-nums; letter-spacing: -.02em; }
.cc-ring svg { position: absolute; inset: 0; overflow: visible; }
.cc-hist { display: flex; align-items: flex-end; gap: 3px; height: 44px; }
.cc-hist i { flex: 1; border-radius: 2px; background: var(--cc-rep); }
.cc-hist i[data-mark] { box-shadow: inset 0 3px 0 var(--cc-red); }
.cc-gate { display: flex; flex-direction: column; align-items: center; gap: 12px; padding-top: 10px; border-radius: 999px; }
.cc-gate-text { writing-mode: vertical-rl; transform: rotate(180deg); font-size: 11.5px; font-weight: 500; color: var(--cc-label); white-space: nowrap; }
.cc-timeline { display: flex; flex-direction: column; gap: 7px; font-size: 11.5px; }
.cc-timeline li { position: relative; display: flex; justify-content: space-between; gap: 10px; padding-left: 15px; color: var(--cc-muted); }
.cc-timeline li::before { content: ""; position: absolute; left: 1px; top: 5px; width: 6px; height: 6px; border-radius: 999px; background: var(--cc-faint); }
.cc-timeline li + li::after { content: ""; position: absolute; left: 3.5px; top: -9px; width: 1px; height: 12px; background: var(--cc-line-strong); }
.cc-timeline li[data-state="done"]::before { background: var(--cc-fg); }
.cc-timeline li[data-state="now"] { color: var(--cc-fg); }
.cc-timeline li[data-state="now"]::before { background: var(--cc-warn); box-shadow: 0 0 8px var(--cc-warn); }
.cc-part { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid var(--cc-line); }
.cc-zone { border-radius: 24px; border: 1px solid var(--cc-zone-line); background: var(--cc-zone); pointer-events: none; }
.cc-zone-label { position: absolute; left: 18px; top: 13px; display: flex; align-items: center; gap: 7px; font-size: 12px; font-weight: 500; color: var(--cc-label); white-space: nowrap; }
.cc-corner { position: absolute; top: -3px; right: -3px; width: 8px; height: 8px; outline: 3px solid var(--cc-ground); }
.cc-caption { position: absolute; left: 1px; max-width: 168px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; color: var(--cc-quiet); }
.cc-main { font-size: 14px; line-height: 19px; letter-spacing: -.005em; }
.cc-sub { margin-top: 3px; font-size: 12px; color: var(--cc-quiet); }
.cc-big { font-size: 24px; font-weight: 600; line-height: 1; letter-spacing: -.03em; }
.cc-alert { display: flex; align-items: center; gap: 7px; margin-top: 3px; font-size: 12px; color: var(--tone); }
.cc-alert .cc-glow-dot { background: var(--tone); }

/* Panel */
.cc-panel-hero { margin-top: 14px; font-size: 20px; line-height: 1.3; font-weight: 500; letter-spacing: -.02em; }
.cc-thumb { border-radius: 12px; padding: 12px; background: var(--cc-raised); border: 1px solid var(--cc-line); }
.cc-thumb[data-bad] { border-color: color-mix(in oklab, var(--cc-red) 45%, transparent); background: linear-gradient(180deg, color-mix(in oklab, var(--cc-red) 12%, var(--cc-raised)), var(--cc-raised)); }
.cc-thumb[data-warn] { border-color: color-mix(in oklab, var(--cc-warn) 40%, transparent); background: linear-gradient(180deg, color-mix(in oklab, var(--cc-warn) 10%, var(--cc-raised)), var(--cc-raised)); }

/* Board */
.cc-ghost {
  position: absolute; left: 30%; top: 58px; pointer-events: none; user-select: none; white-space: nowrap;
  font-size: 184px; font-weight: 800; line-height: 1; letter-spacing: -.045em; text-transform: uppercase;
  color: transparent; -webkit-text-stroke: 1px var(--cc-ghost);
}
.cc-hero-title { font-size: 46px; font-weight: 700; line-height: .92; letter-spacing: -.03em; text-transform: uppercase; }
.cc-cta { display: inline-flex; align-items: center; gap: 12px; height: 32px; padding: 0 3px 0 14px; border-radius: 999px; box-shadow: inset 0 0 0 1px var(--cc-line-strong); font-size: 12px; font-weight: 500; transition: box-shadow .2s ease; }
.cc-cta:hover { box-shadow: inset 0 0 0 1px var(--cc-edge-lit); }
.cc-cta b { padding: 5px 12px; border-radius: 999px; background: var(--cc-btn); color: var(--cc-btn-fg); font-weight: 600; }
.cc-path-line { position: absolute; left: 20px; right: 20px; top: 50%; height: 1px; background: var(--cc-edge); }
.cc-path-line i { position: absolute; top: -2px; width: 5px; height: 5px; border-radius: 999px; background: var(--cc-fg); box-shadow: 0 0 0 5px color-mix(in oklab, var(--cc-fg) 12%, transparent); animation: cc-path 3.4s cubic-bezier(.45,0,.25,1) infinite; }
@keyframes cc-path { 0% { left: 0; opacity: 0; } 10% { opacity: 1; } 90% { opacity: 1; } 100% { left: 100%; opacity: 0; } }
.cc-chip {
  position: relative; z-index: 1; display: flex; flex: 1; align-items: center; gap: 10px; max-width: 220px; height: 50px; padding: 0 12px;
  border-radius: 12px; text-align: left; background: var(--cc-float); border: 1px solid var(--cc-line);
  -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); transition: border-color .2s ease;
}
.cc-chip:hover { border-color: var(--cc-line-strong); }
.cc-chip-title { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 11px; font-weight: 700; letter-spacing: .02em; text-transform: uppercase; }
.cc-chip-sub { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 1px; font-size: 11px; color: var(--cc-quiet); }

.cc-board-wrap { container-type: inline-size; }
.cc-board { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); grid-auto-rows: 180px; grid-auto-flow: dense; gap: 8px; }
@container (max-width: 1100px) { .cc-board { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
.cc-tile {
  position: relative; overflow: hidden; padding: 14px; border-radius: 14px; cursor: pointer; outline: none;
  background: linear-gradient(180deg, var(--cc-surface), var(--cc-surface-2));
  border: 1px solid var(--cc-line); box-shadow: var(--cc-highlight);
  transition: border-color .2s ease, box-shadow .2s ease;
}
.cc-tile:hover, .cc-tile:focus-visible { border-color: var(--cc-line-strong); }
.cc-tile[data-selected] { border-color: var(--cc-edge-lit); box-shadow: var(--cc-highlight), 0 0 0 4px var(--cc-sunk); }
.cc-tile-hot { background: radial-gradient(80% 70% at 85% 95%, var(--cc-hot), transparent 70%), linear-gradient(180deg, var(--cc-surface), var(--cc-surface-2)); }
.cc-tile-title { max-width: 75%; font-size: 13px; font-weight: 700; line-height: 1.12; letter-spacing: .005em; text-transform: uppercase; overflow-wrap: anywhere; }
.cc-tile-sub { max-width: 82%; margin-top: 5px; font-size: 11.5px; color: var(--cc-quiet); }
.cc-tile-open { position: absolute; top: 12px; right: 12px; width: 14px; height: 14px; color: var(--cc-faint); opacity: 0; transition: opacity .2s ease; }
.cc-tile:hover .cc-tile-open { opacity: 1; }
.cc-tile-foot { position: absolute; left: 14px; right: 14px; bottom: 13px; display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; }
.cc-tile-status { display: flex; align-items: center; gap: 7px; min-width: 0; font-size: 12px; color: var(--cc-label); }
.cc-tile-art { display: flex; flex-shrink: 0; align-items: flex-end; }
.cc-tile-row { position: absolute; left: 14px; bottom: 42px; display: flex; }
.cc-cat { font-size: 20px; line-height: 1.08; letter-spacing: -.02em; color: var(--cc-muted); }
.cc-cat b { display: block; font-weight: 700; color: var(--cc-fg); }
.cc-covers { display: flex; }
.cc-covers i { width: 30px; height: 42px; margin-left: -13px; border-radius: 5px; background: linear-gradient(160deg, var(--cc-cover-a), var(--cc-cover-b)); box-shadow: var(--cc-cover-shadow), inset 0 1px 0 rgba(255,255,255,.18); }
.cc-covers i:first-child { margin-left: 0; }
.cc-covers i[data-bad] { background: linear-gradient(160deg, var(--cc-cover-bad-a), var(--cc-cover-bad-b)); }
.cc-covers-lg i { width: 64px; height: 88px; margin-left: -26px; border-radius: 7px; }
.cc-brand { display: grid; place-items: center; width: 40px; height: 54px; margin-left: -12px; border-radius: 6px; color: #fff; box-shadow: var(--cc-cover-shadow), inset 0 1px 0 rgba(255,255,255,.2); transition: transform .25s cubic-bezier(.2,.8,.2,1); }
.cc-brand:first-child { margin-left: 0; }
.cc-brand-sm { width: 30px; height: 40px; margin-left: -9px; border-radius: 5px; }
button.cc-brand:hover, button.cc-glyph:hover { transform: translateY(-4px); }
.cc-glyph { display: grid; place-items: center; width: 30px; height: 30px; margin-left: -8px; border-radius: 9px; background: var(--cc-glyph); color: var(--cc-label); box-shadow: var(--cc-cover-shadow), inset 0 1px 0 rgba(255,255,255,.08); transition: transform .25s cubic-bezier(.2,.8,.2,1); }
.cc-glyph:first-child { margin-left: 0; }
.cc-glyph-lg { width: 40px; height: 54px; border-radius: 6px; }
.cc-hot-title { max-width: 72%; font-size: 30px; font-weight: 700; line-height: .95; letter-spacing: -.025em; text-transform: uppercase; }
.cc-hot-text { max-width: 230px; margin-top: 12px; font-size: 12.5px; line-height: 1.45; color: var(--cc-muted); }
.cc-approvals { position: absolute; top: 12px; right: 12px; bottom: 12px; display: flex; flex-direction: column; gap: 6px; width: 46%; max-width: 230px; }
.cc-mini-approval { flex: 0 0 auto; padding: 8px 10px; border-radius: 10px; background: var(--cc-sunk); box-shadow: inset 0 0 0 1px color-mix(in oklab, var(--cc-warn) 35%, transparent); }
.cc-slots { display: grid; flex-shrink: 0; gap: 3px; }
.cc-slots i { width: 7px; height: 7px; border-radius: 2px; background: var(--cc-track); }
.cc-slots i[data-state="busy"] { background: var(--cc-rep); }
.cc-slots i[data-state="warn"] { background: var(--cc-warn); }
.cc-slots[data-large] { gap: 4px; }
.cc-slots[data-large] i { width: 9px; height: 9px; }

.cc-blink { animation: cc-blink 1.6s ease-in-out infinite; }
@keyframes cc-blink { 50% { opacity: .35; } }
.cc-log-in { animation: cc-log-in .35s ease both; }
@keyframes cc-log-in { from { opacity: 0; transform: translateY(-3px); } }
@media (prefers-reduced-motion: reduce) { .cc-root *, .cc-root *::before { animation: none !important; transition: none !important; } }
`;
