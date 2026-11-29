// The notice shown in place of traces while no Acris server is set up or it does not answer.
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import type { ApiError, ServerProblem } from "@/lib/api";

const TITLE: Record<ServerProblem, string> = {
  "no-server": "Traces need your team's Acris server",
  "server-down": "The Acris server does not answer",
  "server-token": "The Acris server refused the token",
};

/** Shown where traces would be. It says why there are none and opens Settings to fix it. */
export function NeedsServer({ error }: { error: ApiError }) {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col items-start gap-2 p-4">
      <p className="font-medium">{TITLE[error.problem ?? "no-server"]}</p>
      <p className="text-muted-foreground">{error.message}</p>
      <Button size="sm" variant="outline" className="mt-1" onClick={() => void navigate({ to: "/settings" })}>
        Open settings
      </Button>
    </div>
  );
}
