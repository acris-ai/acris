// The Settings page: the workspace folder and the team's Acris server.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { useChangeWorkspace, useWorkspace } from "@/lib/workspace";

export function SettingsPage() {
  const workspace = useWorkspace().data;
  const changeWorkspace = useChangeWorkspace();
  const health = useQuery({ queryKey: ["health"], queryFn: api.health });
  const pickWorkspace = async () => {
    const path = await window.acris.pickFolder();
    if (path) await changeWorkspace(path);
  };

  return (
    <div className="h-full overflow-auto">
      <div className="drag flex h-12 items-center px-6">
        <h1 className="font-semibold">Settings</h1>
      </div>
      <div className="max-w-xl space-y-10 px-6 pb-10">
        <section className="space-y-3">
          <div>
            <h2 className="font-medium">Workspace</h2>
            <p className="text-xs text-muted-foreground">
              The folder that holds your agents. Each agent reads its API keys from the .env file in its own folder.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <code className="flex-1 truncate rounded-md bg-muted/60 px-2 py-1.5 text-xs">{workspace}</code>
            <Button size="sm" variant="outline" onClick={() => void pickWorkspace()}>
              Change…
            </Button>
          </div>
          <dl className="grid grid-cols-[120px_1fr] gap-y-1 text-xs">
            <dt className="text-muted-foreground">Docker</dt>
            <dd>{health.data ? (health.data.docker ? "running" : "not running") : "—"}</dd>
            <dt className="text-muted-foreground">App version</dt>
            <dd>{health.data?.version ?? "—"}</dd>
          </dl>
        </section>

        {workspace && <TeamServer />}
      </div>
    </div>
  );
}

/** The team's Acris server. The URL goes in the workspace's acris.yaml. The token stays on this computer. */
function TeamServer() {
  const queryClient = useQueryClient();
  const config = useQuery({ queryKey: ["server-config"], queryFn: api.server });
  const infra = useQuery({ queryKey: ["infra"], queryFn: api.infra, refetchInterval: 3000 });
  const hasToken = useQuery({ queryKey: ["server-token"], queryFn: () => window.acris.hasServerToken() });
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setUrl(config.data?.url ?? ""), [config.data?.url]);

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["server-config"] }).then(() => queryClient.invalidateQueries({ queryKey: ["infra"] }));
  const saveUrl = async () => {
    setError(null);
    try {
      await api.setServerUrl(url.trim() || null);
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const saveToken = async (value: string | null) => {
    await window.acris.setServerToken(value);
    setToken("");
    await queryClient.invalidateQueries({ queryKey: ["server-token"] });
    await refresh();
  };
  const server = infra.data?.server;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="font-medium">Team server</h2>
        <p className="text-xs text-muted-foreground">
          Your team's Acris server keeps the traces that agents send, so everyone sees them. Agents build and run without it. The URL is
          saved in acris.yaml, so commit it and your team gets it too.
        </p>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-medium" htmlFor="server-url">
          URL
        </label>
        <div className="flex items-center gap-2">
          <Input id="server-url" value={url} placeholder="https://acris.example.com" onChange={(e) => setUrl(e.target.value)} />
          <Button size="sm" variant="outline" disabled={url.trim() === (config.data?.url ?? "")} onClick={() => void saveUrl()}>
            Save
          </Button>
        </div>
        {config.data?.fromEnv && (
          <p className="text-xs text-muted-foreground">ACRIS_SERVER_URL is set, so the app uses that URL instead.</p>
        )}
        {error && <p className="text-xs text-destructive">{error}</p>}
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-medium" htmlFor="server-token">
          Token
        </label>
        <div className="flex items-center gap-2">
          <Input
            id="server-token"
            type="password"
            value={token}
            placeholder={hasToken.data ? "Saved. Type a new one to replace it." : "Only needed when the server has one"}
            onChange={(e) => setToken(e.target.value)}
          />
          <Button size="sm" variant="outline" disabled={!token.trim()} onClick={() => void saveToken(token)}>
            Save
          </Button>
          {hasToken.data && (
            <Button size="sm" variant="ghost" onClick={() => void saveToken(null)}>
              Remove
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          The token stays on this computer. Agents you run from this app send it with their traces.
        </p>
      </div>

      {server?.configured && (
        <p className="text-xs">
          {server.error ? (
            <span className="text-destructive">{server.error}</span>
          ) : (
            <span className="text-emerald-600 dark:text-emerald-400">Connected to {server.url}.</span>
          )}
        </p>
      )}
    </section>
  );
}
