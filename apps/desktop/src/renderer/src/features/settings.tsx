// The Settings page: where agents live and the team's Acris server.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAgentsFolder, useChangeAgentsFolder } from "@/lib/agents-folder";
import { api } from "@/lib/api";

const tilde = (path: string | undefined) => path?.replace(/^\/Users\/[^/]+/, "~");

export function SettingsPage() {
  const queryClient = useQueryClient();
  const folder = useAgentsFolder().data;
  const changeFolder = useChangeAgentsFolder();
  const health = useQuery({ queryKey: ["health"], queryFn: api.health });
  const [added, setAdded] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const pickFolder = async () => {
    const path = await window.acris.pickFolder();
    if (path) await changeFolder(path);
  };
  const addAgents = async () => {
    const path = await window.acris.pickFolder();
    if (!path) return;
    setError(null);
    try {
      const agents = await api.addAgents(path);
      setAdded(agents.length ? `Added ${agents.map((a) => a.name).join(", ")}.` : "Every agent there is already added.");
      await queryClient.invalidateQueries({ queryKey: ["infra"] });
    } catch (e) {
      setAdded(null);
      setError((e as Error).message);
    }
  };

  return (
    <div className="h-full overflow-auto">
      <div className="drag flex h-12 items-center px-6">
        <h1 className="font-semibold">Settings</h1>
      </div>
      <div className="max-w-xl space-y-10 px-6 pb-10">
        <section className="space-y-3">
          <div>
            <h2 className="font-medium">Agents</h2>
            <p className="text-xs text-muted-foreground">
              An agent folder can be anywhere. This app and the acris command keep the same list of agents in{" "}
              {tilde(health.data?.home) ?? "~/.acris"}. Each agent reads its API keys from the .env file in its own folder.
            </p>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium">New agents go in</label>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-md bg-muted/60 px-2 py-1.5 text-xs">{tilde(folder)}</code>
              <Button size="sm" variant="outline" onClick={() => void pickFolder()}>
                Change…
              </Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Button size="sm" variant="outline" onClick={() => void addAgents()}>
              Add existing agents…
            </Button>
            <p className="text-xs text-muted-foreground">Pick an agent folder, or a folder with one agent in each subfolder.</p>
            {added && <p className="text-xs text-emerald-600 dark:text-emerald-400">{added}</p>}
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>
          <dl className="grid grid-cols-[120px_1fr] gap-y-1 text-xs">
            <dt className="text-muted-foreground">Docker</dt>
            <dd>{health.data ? (health.data.docker ? "running" : "not running") : "—"}</dd>
            <dt className="text-muted-foreground">App version</dt>
            <dd>{health.data?.version ?? "—"}</dd>
          </dl>
        </section>

        <TeamServer />
      </div>
    </div>
  );
}

/** The team's Acris server. The URL goes in ~/.acris/acris.yaml. The token stays in the app's own settings. */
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
          saved in ~/.acris/acris.yaml. An acris.yaml in a project folder above its agents overrides it for those agents.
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
