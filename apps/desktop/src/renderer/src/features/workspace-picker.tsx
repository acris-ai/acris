// The first screen, shown until the user picks the workspace folder the app works in.
import { FolderOpenIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useChangeWorkspace } from "@/lib/workspace";

export function WorkspacePicker() {
  const changeWorkspace = useChangeWorkspace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = async (path: string | null) => {
    if (!path) return;
    setBusy(true);
    setError(null);
    try {
      await changeWorkspace(path);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <div className="app drag flex h-full items-center justify-center">
      <div className="no-drag w-[420px] space-y-5 rounded-xl border bg-card/80 p-8 shadow-sm">
        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold tracking-tight">Choose a workspace</h1>
          <p className="text-sm text-muted-foreground">
            A workspace is a folder of agents, one agent per subfolder. Each agent is an <code className="text-xs">agent.ts</code> file and
            a <code className="text-xs">package.json</code> that you edit in your IDE.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <Button disabled={busy} onClick={() => void choose("~/acris")}>
            Use ~/acris
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => void window.acris.pickFolder().then(choose)}>
            <FolderOpenIcon /> Choose a folder…
          </Button>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>
    </div>
  );
}
