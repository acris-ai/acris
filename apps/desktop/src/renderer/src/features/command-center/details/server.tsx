// The panel for the team's Acris server.
import { useNavigate } from "@tanstack/react-router";
import { ago } from "@/lib/format";
import { useOpenTrace } from "@/lib/navigation";
import { Command, Hero, List, Stack } from "../blocks";
import type { Live, Part } from "../parts";
import { Fields, Section } from "../ui";

/** The team's Acris server. Only traces need it, so this panel mostly says how to set it up. */
export function ServerDetail({ part, data }: { part: Part; data: Live }) {
  const navigate = useNavigate();
  const openTrace = useOpenTrace();
  const s = data.infra.server;
  const openSettings = (
    <button className="cc-btn self-start" onClick={() => void navigate({ to: "/settings" })}>
      {s.configured ? "Open settings" : "Set it up in Settings"}
    </button>
  );

  if (!s.configured) {
    return (
      <>
        <Hero title="Not set up">
          Your team's Acris server keeps the traces that agents send, so everyone sees them. Agents build and run without it.
        </Hero>
        <Stack>
          {openSettings}
          <Section title="Try one on this computer">
            <div className="flex flex-col gap-1.5">
              <Command>npm install -g @acrisai/server</Command>
              <Command>acris-server</Command>
            </div>
            <p className="mt-2 text-[12px] cc-muted">Then set http://127.0.0.1:4100 as the server URL.</p>
          </Section>
        </Stack>
      </>
    );
  }

  return (
    <>
      <Hero title={part.status}>{s.error ?? "It keeps the traces that agents send. Everyone who sets this URL sees the same traces."}</Hero>
      <Stack>
        {s.error && openSettings}
        <Section title="Details">
          <Fields
            fields={[
              ["URL", s.url ?? ""],
              ["Version", s.version ?? "unknown"],
            ]}
          />
        </Section>
        {!s.error && (
          <Section title="Recent traces">
            <List
              empty="No traces yet."
              rows={data.traces.slice(0, 8).map((t) => ({
                key: t.trace_id,
                left: t.agent ?? "unknown",
                middle: t.input ?? t.name,
                right: ago(t.start_ns / 1e6),
                tone: t.error ? "red" : undefined,
                open: () => openTrace(t.trace_id),
              }))}
            />
            <button className="cc-btn-ghost cc-btn-xs mt-3" onClick={() => void navigate({ to: "/traces" })}>
              Open traces
            </button>
          </Section>
        )}
      </Stack>
    </>
  );
}
