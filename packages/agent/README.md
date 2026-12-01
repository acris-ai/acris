# @acrisai/agent

The `AcrisAgent` class and the HTTP server for Acris agents. It wraps an [AI SDK](https://ai-sdk.dev) `ToolLoopAgent` and
serves it over the `acris.agent/v1` contract: `/health`, `/v1/agent`, `/v1/chat`, `/v1/tools` and
`/v1/tools/:name`.

```ts
import { AcrisAgent } from "@acrisai/agent";
import { anthropic } from "@ai-sdk/anthropic";
import { tool } from "ai";
import { z } from "zod";

const agent = new AcrisAgent({
  model: anthropic("claude-sonnet-5-5"),
  instructions: "You are a helpful assistant.",
  tools: {
    add: tool({
      description: "Adds two numbers.",
      inputSchema: z.object({ a: z.number(), b: z.number() }),
      execute: async ({ a, b }) => a + b,
    }),
  },
});

export default agent;
```

MCP servers go in the `mcp` setting. Each entry is the `transport` setting of the AI SDK's `createMCPClient`,
so any AI SDK transport works. Their tools are loaded when the agent starts and are named `<server>_<tool>`:

```ts
const agent = new AcrisAgent({
  model: anthropic("claude-sonnet-5-5"),
  mcp: {
    github: {
      type: "http",
      url: "https://api.githubcopilot.com/mcp/",
      headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` },
    },
  },
});
```

`acris agent create` from `@acrisai/cli` creates an agent that already depends on this package, and `acris agent watch`
runs it in Docker.

The server reads its settings from environment variables, so one image runs anywhere. `ACRIS_API_KEY`
protects the `/v1` routes. `OTEL_EXPORTER_OTLP_ENDPOINT` turns on traces.

Acris is licensed under Apache-2.0.
