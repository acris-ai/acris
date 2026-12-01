// The agent actions that more than one part of the app offers, such as start, build and stop.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api, type Agent } from "@/lib/api";

/** Start, watch, build, stop and rollback with shared busy and error state, and a build log. */
export function useAgentActions(agent: Agent) {
  const queryClient = useQueryClient();
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["agents"] });
    void queryClient.invalidateQueries({ queryKey: ["infra"] });
    void queryClient.invalidateQueries({ queryKey: ["history", agent.name] });
  };

  const act = async (label: string, work: () => Promise<unknown>) => {
    setBusyLabel(label);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyLabel(null);
      refresh();
    }
  };

  const appendLog = (line: string) => setLog((l) => [...l.slice(-500), line]);

  return {
    busy: busyLabel !== null,
    busyLabel,
    error,
    log,
    // Start builds the code first when it changed. On a running agent it works as a restart.
    start: () =>
      act("Starting…", () => {
        setLog([]);
        return api.start(agent.name, undefined, appendLog);
      }),
    // Watch mode runs the code in the folder and reloads it on every save. It creates no version.
    watch: () =>
      act("Starting…", () => {
        setLog([]);
        return api.watch(agent.name, appendLog);
      }),
    build: (bump?: string) =>
      act("Building…", async () => {
        setLog([]);
        await api.build(agent.name, bump, appendLog);
      }),
    startVersion: (version: string) => act("Starting…", () => api.start(agent.name, version, appendLog)),
    rollback: (to?: string) => act("Rolling back…", () => api.rollback(agent.name, to)),
    stop: () => act("Stopping…", () => api.stop(agent.name)),
  };
}
