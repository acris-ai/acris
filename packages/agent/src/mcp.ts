// Connects an agent straight to its MCP servers. No gateway or Acris server sits in between.
import { createMCPClient, type MCPClient, type MCPClientConfig } from "@ai-sdk/mcp";
import type { ToolSet } from "ai";
import type { AcrisAgent } from "./agent.ts";

/** How to reach one MCP server. It is the AI SDK's transport setting, so every AI SDK transport works. */
export type McpServer = MCPClientConfig["transport"];

/**
 * Connects to the agent's MCP servers and adds their tools to the agent. It returns the clients, so the
 * caller can close them. A tool is named `<server>_<tool>`, so two servers can have tools with the same name.
 */
export async function connectMcp(acris: AcrisAgent): Promise<MCPClient[]> {
  const clients: MCPClient[] = [];
  for (const [server, transport] of Object.entries(acris.mcp)) {
    let tools: ToolSet;
    try {
      const client = await createMCPClient({ transport });
      clients.push(client);
      tools = (await client.tools()) as ToolSet;
    } catch (error) {
      await Promise.all(clients.map((client) => client.close()));
      throw new Error(`MCP server "${server}" failed: ${error instanceof Error ? error.message : error}`);
    }
    acris.addTools(Object.fromEntries(Object.entries(tools).map(([name, tool]) => [`${server}_${name}`, tool])));
  }
  return clients;
}
