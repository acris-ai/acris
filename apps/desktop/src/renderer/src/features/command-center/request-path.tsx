// The request path shown at the top of the board.
import { BotIcon, CpuIcon, SquareTerminalIcon, type LucideIcon } from "lucide-react";
import { count, type Live } from "./parts";

type Step = { icon: LucideIcon; title: string; sub: string; open: () => void };

/** The way a request travels, from the clients to the model providers. Each step opens its part. */
export function RequestPath({ data }: { data: Live }) {
  const { infra } = data;
  const env = infra.environments[0];
  const models = [...data.parts.values()].filter((p) => p.kind === "model");
  const steps: Step[] = [
    { icon: SquareTerminalIcon, title: "Clients", sub: "CLI and this app", open: () => data.select("cli") },
    {
      icon: BotIcon,
      title: count(infra.agents.length, "agent"),
      sub: `in Docker, ${env?.name ?? "local"}`,
      open: () => data.select(env ? `env:${env.name}` : null),
    },
    {
      icon: CpuIcon,
      title: count(models.length, "model provider"),
      sub: models.map((m) => m.name).join(", ") || "None yet",
      open: () => data.select(models[0]?.id ?? null),
    },
  ];
  return (
    <div className="min-w-[560px] flex-1 pb-1">
      <div className="mb-3 text-[12.5px] cc-muted">Request path</div>
      <div className="relative flex justify-between gap-3">
        <div className="cc-path-line">
          <i />
        </div>
        {steps.map((s) => (
          <button
            key={s.title}
            className="cc-chip"
            onClick={(e) => {
              e.stopPropagation();
              s.open();
            }}
          >
            <s.icon className="size-4 shrink-0 cc-muted" strokeWidth={1.8} />
            <span className="min-w-0">
              <span className="cc-chip-title">{s.title}</span>
              <span className="cc-chip-sub">{s.sub}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
