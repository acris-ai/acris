import { AcrisAgent } from "@acrisai/agent";
import { {{providerFn}} } from "{{providerPackage}}";
import { tool } from "ai";
import { z } from "zod";

const agent = new AcrisAgent({
  model: {{providerFn}}("{{modelId}}"),
  instructions: "You are a helpful assistant. Use the tools when they help answer the question.",
  tools: {
    getTime: tool({
      description: "Returns the current date and time in ISO 8601 format.",
      inputSchema: z.object({}),
      execute: async () => new Date().toISOString(),
    }),
    add: tool({
      description: "Adds two numbers.",
      inputSchema: z.object({ a: z.number(), b: z.number() }),
      execute: async ({ a, b }) => a + b,
    }),
  },
  // MCP servers add their tools as <server>_<tool>. Each entry is an AI SDK MCP transport.
  // mcp: {
  //   github: {
  //     type: "http",
  //     url: "https://api.githubcopilot.com/mcp/",
  //     headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` },
  //   },
  // },
});

export default agent;
