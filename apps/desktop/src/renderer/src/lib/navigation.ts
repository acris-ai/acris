// Links between pages that more than one feature needs.
import { useNavigate } from "@tanstack/react-router";

/** Opens one trace on the Traces page. Chat replies and tool results link to their trace this way. */
export function useOpenTrace() {
  const navigate = useNavigate();
  return (traceId: string) => void navigate({ to: "/traces", search: { traceId } });
}
