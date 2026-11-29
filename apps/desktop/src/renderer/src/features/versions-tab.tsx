// The Versions tab of an agent's panel: the built versions, the deployments and rollback.
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { api, type Agent } from "@/lib/api";
import { ago } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useAgentActions } from "./use-agent-actions";

export function VersionsTab({ agent }: { agent: Agent }) {
  const history = useQuery({ queryKey: ["history", agent.name], queryFn: () => api.history(agent.name), refetchInterval: 5000 });
  const actions = useAgentActions(agent);
  const logRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [actions.log]);

  const h = history.data;
  const canRollback = (h?.deployments.filter((d) => d.version && d.version !== h.current).length ?? 0) > 0;

  return (
    <div className="space-y-6 p-4">
      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="xsm" disabled={actions.busy} onClick={() => actions.build("auto")}>
            Build
          </Button>
          <Button size="xsm" variant="outline" disabled={actions.busy} onClick={() => actions.build("minor")}>
            Build as {bumpMinor(agent.version)}
          </Button>
          <Button size="xsm" variant="outline" disabled={actions.busy || !canRollback} onClick={() => actions.rollback()}>
            Roll back
          </Button>
          {actions.busy && <span className="text-xs text-muted-foreground">{actions.busyLabel}</span>}
        </div>
        <p className="text-xs text-muted-foreground">
          Each build is an immutable version: the version in package.json plus a hash of the code. Build bumps the patch number when the
          code changed since the last build.
        </p>
        {actions.error && <p className="whitespace-pre-wrap text-xs text-destructive">{actions.error}</p>}
        {actions.log.length > 0 && (
          <pre ref={logRef} className="max-h-48 overflow-auto rounded-md bg-muted/60 p-2 font-mono text-[11px] leading-relaxed">
            {actions.log.join("\n")}
          </pre>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Versions</h3>
        {!h?.versions.length && <p className="text-muted-foreground">No builds yet.</p>}
        <div className="divide-y rounded-md border">
          {h?.versions.map((v) => {
            const current = v.version === h.current;
            return (
              <div key={v.version} className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-mono text-xs">
                    {v.version}
                    {current && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-px font-sans text-emerald-700 dark:text-emerald-400">local</span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    built {ago(v.created_at)}
                    {v.git_sha && ` · git ${v.git_sha}`}
                  </div>
                </div>
                {!current && (
                  <Button size="xsm" variant="ghost" disabled={actions.busy} onClick={() => actions.startVersion(v.version)}>
                    Start this version
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Deployments · local</h3>
        {!h?.deployments.length && <p className="text-muted-foreground">Nothing deployed yet.</p>}
        <ol className="space-y-1.5 text-xs">
          {h?.deployments.slice(0, 20).map((d) => (
            <li key={d.id} className="flex justify-between gap-2">
              <span>
                <span className={cn("font-medium", d.action === "rollback" && "text-amber-600 dark:text-amber-400")}>{d.action}</span>{" "}
                <span className="font-mono text-muted-foreground">{d.version ?? ""}</span>
              </span>
              <span className="text-muted-foreground">
                {d.actor} · {ago(d.created_at)}
              </span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

function bumpMinor(version: string): string {
  const [a = 0, b = 0] = version.split(".").map(Number);
  return `${a}.${b + 1}.0`;
}
