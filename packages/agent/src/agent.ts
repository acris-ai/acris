// AcrisAgent wraps the AI SDK's ToolLoopAgent with the details Acris serves: name, description, model and MCP servers.
import { stepCountIs, ToolLoopAgent, type LanguageModel, type ToolSet } from "ai";
import { errorMessage } from "./errors.ts";
import type { McpServer } from "./mcp.ts";

export type AcrisAgentSettings = {
  /** Defaults to the package.json name, which the Acris build passes in as ACRIS_AGENT_NAME. */
  name?: string;
  /** Defaults to the package.json description. */
  description?: string;
  model: LanguageModel;
  instructions?: string;
  tools?: ToolSet;
  /** MCP servers by name. Their tools are loaded when the agent starts. */
  mcp?: Record<string, McpServer>;
  /** Upper bound on model calls per chat turn. */
  maxSteps?: number;
};

/**
 * An AI SDK ToolLoopAgent plus the details Acris needs to serve it: name, description, model and MCP servers.
 * An agent's agent.ts creates one and exports it as the default export.
 */
export class AcrisAgent {
  readonly name: string;
  readonly description: string;
  readonly model: { provider: string; id: string };
  readonly mcp: Record<string, McpServer>;
  tools: ToolSet;
  /** Runs the chats. It is rebuilt when tools are added, because a ToolLoopAgent's tools are fixed. */
  toolLoop: ToolLoopAgent<never, ToolSet>;
  private readonly settings: AcrisAgentSettings;

  constructor(settings: AcrisAgentSettings) {
    const name = settings.name ?? process.env.ACRIS_AGENT_NAME ?? "agent";
    if (!/^[a-z][a-z0-9-]*$/.test(name)) {
      throw new Error(`Agent name "${name}" must be lowercase letters, digits and dashes.`);
    }
    this.settings = settings;
    this.name = name;
    this.description = settings.description ?? process.env.ACRIS_AGENT_DESCRIPTION ?? "";
    this.model = describeModel(settings.model);
    this.mcp = settings.mcp ?? {};
    this.tools = settings.tools ?? {};
    this.toolLoop = this.createToolLoop();
  }

  /** Adds tools that are known only at startup, such as MCP tools. */
  addTools(tools: ToolSet) {
    this.tools = { ...this.tools, ...tools };
    this.toolLoop = this.createToolLoop();
  }

  private createToolLoop() {
    return new ToolLoopAgent({
      id: this.name,
      model: this.settings.model,
      instructions: this.settings.instructions,
      tools: this.tools,
      stopWhen: stepCountIs(this.settings.maxSteps ?? 10),
      // functionId names the root span "invoke_agent <name>" instead of the model id.
      telemetry: { functionId: this.name },
      // The AI SDK prints the whole error and its stack by default. One line keeps the logs readable.
      onError: ({ error }) => console.error(`[acris] Chat failed: ${errorMessage(error)}`),
    });
  }
}

function describeModel(model: LanguageModel): { provider: string; id: string } {
  if (typeof model === "string") {
    const [provider, ...rest] = model.split("/");
    return rest.length ? { provider: provider!, id: rest.join("/") } : { provider: "gateway", id: model };
  }
  return { provider: model.provider, id: model.modelId };
}
