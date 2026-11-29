// The entry of @acrisai/agent: AcrisAgent for agent code, and serve() for the server that runs it.

// Gives agent code the Node globals, such as process, without a tsconfig in each agent folder.
/// <reference types="node" preserve="true" />
import type { MCPClient } from "@ai-sdk/mcp";
import { serve as listen } from "@hono/node-server";
import { createApp } from "./app.ts";
import type { AcrisAgent } from "./agent.ts";
import { connectMcp } from "./mcp.ts";
import { startTelemetry, stopTelemetry } from "./telemetry.ts";

export { createApp, CONTRACT_VERSION, type AppOptions, type Manifest, type ToolInfo } from "./app.ts";
export { AcrisAgent, type AcrisAgentSettings } from "./agent.ts";
export { connectMcp, type McpServer } from "./mcp.ts";

/** Starts the agent server on Node or Bun. Configuration comes from env vars, so one image runs anywhere. */
export async function serve(agent: AcrisAgent) {
  const env = process.env;
  const version = env.ACRIS_AGENT_VERSION ?? "dev";
  startTelemetry({ name: agent.name, version });
  let mcpClients: MCPClient[];
  try {
    mcpClients = await connectMcp(agent);
  } catch (error) {
    console.error(`[acris] ${agent.name} cannot load its MCP tools: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }

  const app = createApp(agent, {
    version,
    gitSha: env.ACRIS_GIT_SHA || undefined,
    apiKey: env.ACRIS_API_KEY || undefined,
    corsOrigins: env.ACRIS_CORS_ORIGINS?.split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  });

  const port = Number(env.PORT ?? 8080);
  const server = listen({ fetch: app.fetch, port, hostname: env.HOST ?? "0.0.0.0" });
  console.log(`[acris] ${agent.name}@${version} listening on :${port}`);

  const shutdown = () => {
    server.close(async () => {
      await Promise.all(mcpClients.map((client) => client.close()));
      await stopTelemetry();
      process.exit(0);
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  return server;
}
