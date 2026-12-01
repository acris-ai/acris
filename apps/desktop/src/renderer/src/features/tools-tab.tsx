// The Tools tab of an agent's panel. It lists the tools and calls one directly with a given input.
import { useQuery } from "@tanstack/react-query";
import { ActivityIcon, PlayIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api, type Agent, type JsonSchema, type ToolInfo } from "@/lib/api";
import { useOpenTrace } from "@/lib/navigation";

export function ToolsTab({ agent }: { agent: Agent }) {
  const running = agent.status === "running";
  // The manifest comes with the agent list, which the app polls. In watch mode the CLI reads it again on every
  // poll, so a tool changed in the code shows here within seconds. The live call covers an agent with no manifest yet.
  const manifestTools = agent.manifest?.tools as ToolInfo[] | undefined;
  const tools = useQuery({ queryKey: ["tools", agent.name], queryFn: () => api.tools(agent.name), enabled: running && !manifestTools });
  const list = manifestTools ?? tools.data ?? [];

  return (
    <div className="space-y-3 p-4">
      <p className="text-xs text-muted-foreground">
        Every tool is also an API: <code>POST /v1/tools/&lt;name&gt;</code> on the agent. Calls made here are traced.
      </p>
      {!running && <p className="text-muted-foreground">Start the agent to call its tools.</p>}
      {list.map((tool) => (
        // A changed schema remounts the card, so the JSON editor starts from the new fields.
        <ToolCard key={tool.name + JSON.stringify(tool.inputSchema)} agent={agent.name} tool={tool} disabled={!running} />
      ))}
    </div>
  );
}

type Field = { name: string; schema: JsonSchema; required: boolean };

function ToolCard({ agent, tool, disabled }: { agent: string; tool: ToolInfo; disabled: boolean }) {
  const openTrace = useOpenTrace();
  const props = tool.inputSchema.properties ?? {};
  const fields: Field[] = Object.entries(props).map(([name, schema]) => ({
    name,
    schema,
    required: tool.inputSchema.required?.includes(name) ?? false,
  }));
  // Simple flat schemas get a form; anything nested gets a JSON editor.
  const simple = fields.every((f) => ["string", "number", "integer", "boolean"].includes(String(f.schema.type)));
  const [values, setValues] = useState<Record<string, string>>({});
  const [json, setJson] = useState(() =>
    JSON.stringify(Object.fromEntries(fields.map((f) => [f.name, f.schema.default ?? null])), null, 2),
  );
  const [result, setResult] = useState<{ output?: unknown; error?: string; traceId?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const buildInput = (): unknown => {
    if (!simple) return JSON.parse(json);
    const input: Record<string, unknown> = {};
    for (const f of fields) {
      const raw = values[f.name];
      if (raw === undefined || raw === "") continue;
      input[f.name] = f.schema.type === "boolean" ? raw === "true" : f.schema.type === "string" ? raw : Number(raw);
    }
    return input;
  };

  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      setResult(await api.callTool(agent, tool.name, buildInput()));
    } catch (e) {
      setResult({ error: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-lg border bg-card/60 p-3">
      <div>
        <div className="font-mono text-sm font-medium">{tool.name}</div>
        <div className="text-xs text-muted-foreground">{tool.description}</div>
      </div>
      {simple ? (
        fields.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {fields.map((f) => (
              <div key={f.name} className="space-y-1">
                <Label className="text-xs">
                  {f.name}
                  {f.required && <span className="text-destructive"> *</span>}
                  <span className="ml-1 font-normal text-muted-foreground">{String(f.schema.type)}</span>
                </Label>
                <Input
                  className="h-8"
                  placeholder={f.schema.description}
                  value={values[f.name] ?? ""}
                  onChange={(e) => setValues((v) => ({ ...v, [f.name]: e.target.value }))}
                />
              </div>
            ))}
          </div>
        )
      ) : (
        <Textarea className="font-mono text-xs" rows={5} value={json} onChange={(e) => setJson(e.target.value)} />
      )}
      <div className="flex items-center gap-2">
        <Button size="xsm" disabled={disabled || busy} onClick={() => void run()}>
          <PlayIcon /> {busy ? "Running…" : "Run"}
        </Button>
        {result?.traceId && (
          <button
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            onClick={() => openTrace(result.traceId!)}
          >
            <ActivityIcon className="size-3" /> View trace
          </button>
        )}
      </div>
      {result && (
        <pre className={`overflow-auto rounded-md bg-muted/60 p-2 font-mono text-xs ${result.error ? "text-destructive" : ""}`}>
          {result.error ?? JSON.stringify(result.output, null, 2)}
        </pre>
      )}
    </div>
  );
}
