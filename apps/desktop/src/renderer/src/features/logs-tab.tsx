// The Logs tab of an agent's panel. It follows the container's output.
import { useEffect, useRef, useState } from "react";
import { api, type Agent } from "@/lib/api";

export function LogsTab({ agent }: { agent: Agent }) {
  const [text, setText] = useState("");
  const ref = useRef<HTMLPreElement>(null);
  const live = agent.status === "running" || agent.status === "starting" || agent.status === "unhealthy" || agent.status === "error";

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    setText("");
    void (async () => {
      try {
        const res = await fetch(api.logsUrl(agent.name), { signal: controller.signal });
        const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          setText((t) => (t + value).slice(-200_000));
        }
      } catch {
        // aborted when the tab closes or the agent stops
      }
    })();
    return () => controller.abort();
  }, [agent.name, live]);

  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [text]);

  if (!live) return <p className="p-4 text-muted-foreground">The agent is not running.</p>;
  return (
    <pre ref={ref} className="h-full overflow-auto whitespace-pre-wrap p-4 font-mono text-[11px] leading-relaxed">
      {text || "Waiting for output…"}
    </pre>
  );
}
