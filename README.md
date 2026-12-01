# Acris

Acris is an open-source platform for building, running and governing AI agents.

You write an agent with the [AI SDK](https://ai-sdk.dev) in TypeScript. The `acris` CLI packs it into a
Docker image, runs it, and versions every build. Each image is a standalone service, so it runs anywhere
Docker runs. An agent uses tools from its own code and from any MCP server. A desktop app shows all your
agents on a board and a canvas.

Each part works on its own:

| Part | What it does | Needs |
|---|---|---|
| `acris` CLI | Creates, builds, runs, versions and rolls back agents. | Docker |
| Agent image | Serves one agent over HTTP. | Its env vars |
| Desktop app | Does what the CLI does, on a board and a canvas. | Docker |
| Acris server | Keeps the traces of the whole team in one place. | Optional |

The MCP gateway and the Acris server are in this repository, but they are not on npm yet. The first
release publishes the CLI and the agent package.

## Quick start

You need Docker (Docker Desktop, OrbStack or Colima) and Node.js 22.18+ or [Bun](https://bun.sh) 1.4+.
Acris installs agent dependencies with Bun when it is installed, and with npm otherwise.

```bash
npm install -g @acrisai/cli        # or: bun add -g @acrisai/cli
```

Create an agent and run it. `acris agent create` creates the agent in a new folder inside the current one:

```bash
cd ~/dev
acris agent create hello-agent --description "Answers questions and tells the time."
echo "ANTHROPIC_API_KEY=sk-ant-..." >> hello-agent/.env
acris agent watch hello-agent      # runs in Docker, reloads on save; Ctrl+C stops it
```

`acris agent start` runs the agent in the background instead. It builds the code first when the code
changed, so your last edit always runs. Run it again after a change to restart the agent.
`acris agent stop` stops it.

Every command works from any folder, as `docker` does. Inside an agent folder, commands need no agent name.
Elsewhere, name the agent: `acris agent logs hello-agent`. `acris agent ls` lists every agent on this
computer. Acris keeps that list, the versions and its settings in `~/.acris`. An agent folder that is not on
the list yet, such as one you cloned, needs `acris agent add <folder>`. The agent then appears in
`acris agent ls` and in the desktop app.

In a second terminal:

```bash
acris agent chat hello-agent -m "What time is it?"
acris agent call hello-agent --tool add --input '{"a": 2, "b": 3}'
```

Release a version and roll back:

```bash
acris agent build hello-agent --bump patch                  # immutable version, e.g. 0.1.1-3f9c2ab
acris agent start hello-agent --version 0.1.1-3f9c2ab       # runs it in the background, records a deployment
acris agent versions hello-agent
acris agent rollback hello-agent
```

`acris status` shows Docker, every agent and the server in one view. None of these commands needs a
server. Type `acris` to see the command groups, and `acris agent` to see the agent commands. A command
with a missing or wrong argument prints its usage and examples. Every command accepts `--json`.

Each agent gets its own port on 127.0.0.1, from 8100 up. It moves to the next free port when another
program took its port. To fix the port, add `"port": 8200` to the `"acris"` key in the agent's
`package.json`.

## MCP servers

An agent connects to MCP servers directly. Add them to the `mcp` setting in `agent.ts`. Their tools
appear next to the agent's own tools, named `<server>_<tool>`:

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

Each entry is the `transport` setting of the AI SDK's
[`createMCPClient`](https://ai-sdk.dev/docs/ai-sdk-core/mcp-tools). It takes an HTTP or SSE server as
above, or any transport object, such as the AI SDK's stdio transport. A stdio server runs inside the
agent's container, so its program must be in the image.

Put `GITHUB_TOKEN` in the agent's `.env`, and add it to `"env"` under the `"acris"` key in `package.json`.
`acris status` and the desktop app then show when the key is missing.

The agent connects when it starts, so restart it after you change a server. An agent stops at startup when
a server does not answer, and the error names that server. To control the connection yourself, call
`createMCPClient` in `agent.ts` and pass its tools in `tools`.

## The desktop app

The desktop app runs from a clone of this repository. It is not packaged yet.

```bash
git clone https://github.com/acris-ai/acris.git acris && cd acris
bun install
bun run desktop
```

The board and the command center show the agents on this computer, Docker, the model providers and the
team server. From there
you create agents, build and run them, chat, call tools and browse versions. A switch in the top bar shows a demo platform on Kubernetes instead.

The app runs the CLI's code inside its own process, so it needs no server. Each engineer runs their own
copy. The app and the CLI share `~/.acris` and the same Docker containers, so each shows what the other
started.

## Traces and the team server

Traces are the one part that needs the Acris server. A team deploys one server, and every engineer's agents
send their traces to it. Without a server, agents build and run as usual and send no traces.

The server is not on npm yet. To try it, start it from a clone of this repository:

```bash
bun run server                     # listens on 127.0.0.1:4100
```

Then put its URL in `~/.acris/acris.yaml`, or set it on the desktop app's settings page:

```yaml
server:
  url: http://127.0.0.1:4100
```

A team can also put an `acris.yaml` with the same `server` section in the repository folder above its
agents and commit it. That file wins over each engineer's own for the agents below it. Agents send
traces from their next start:

```bash
acris trace ls
acris trace show <id>
```

A server that the team shares over a network needs a token. Start it with `ACRIS_SERVER_TOKEN` set and
`--host 0.0.0.0`, and put it behind HTTPS. Each engineer sets the same token in `ACRIS_SERVER_TOKEN` or
in the desktop app's settings. The token never goes in `acris.yaml`.

To send an agent's traces to Langfuse, Datadog or any other OpenTelemetry backend instead, set
`OTEL_EXPORTER_OTLP_ENDPOINT` in the agent's `.env`.

## What an agent looks like

An agent folder holds only your code. The CLI generates the Dockerfile and the server entry at build time.

```
hello-agent/
  agent.ts                model, instructions and tools
  package.json            name, version, description, dependencies
  tsconfig.json           TypeScript settings for your editor
  .env                    provider and MCP server keys (git-ignored)
```

```ts
// hello-agent/agent.ts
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

`AcrisAgent` wraps the AI SDK's `ToolLoopAgent`. It adds what Acris needs to serve the agent: its name,
model and MCP servers.

Every agent image serves the same API:

| Endpoint | Purpose |
|---|---|
| `GET /health` | Liveness check. |
| `GET /v1/agent` | Name, version, model and tools. |
| `POST /v1/chat` | Chat. The response is the AI SDK UI message stream, so `useChat` and AI Elements render it directly. |
| `GET /v1/tools` | Tools with their JSON Schema inputs. |
| `POST /v1/tools/:name` | Calls one tool directly. |

Set `ACRIS_API_KEY` in the agent's `.env` to require `Authorization: Bearer <key>` on every `/v1` route.

## Configuration

Acris keeps what belongs to this computer in `~/.acris`, as Claude Code does with `~/.claude`.
Set `ACRIS_HOME` to use another folder.

```
~/.acris/
  acris.yaml                your settings: the database and the team server
  acris.db                  the agent folders, versions, deployments and ports
```

`~/.acris/acris.yaml` sets where the CLI keeps its data and which server keeps the team's traces:

```yaml
database:
  driver: sqlite            # only sqlite today; the Store interface is where a Postgres driver goes
  path: acris.db            # relative to ~/.acris
server:                     # optional
  url: https://acris.example.com
```

An `acris.yaml` in a folder above an agent belongs to that project. Its `server.url` wins over yours
for the agents below it. `ACRIS_SERVER_URL` wins over both. The server's token comes from
`ACRIS_SERVER_TOKEN` or the desktop app's settings.

API keys live in each agent's `.env` file, never in `acris.yaml`.

## Repository

| Path | What it is |
|---|---|
| `packages/agent` | `@acrisai/agent`: the `AcrisAgent` class and the agent HTTP server. It runs inside each image. |
| `packages/cli` | `@acrisai/cli`: the `acris` command and the agent code it runs: scaffold, build, run, versions. |
| `packages/cli/templates/agent-ts` | The files `acris agent create` copies, and the Dockerfile every TypeScript agent is built with. |
| `packages/gateway` | `@acrisai/gateway`: the MCP gateway service. Not published yet. |
| `packages/server` | `@acrisai/server`: the optional team server. It keeps the traces that agents send. Not published yet. |
| `apps/desktop` | The Electron desktop app. |
| `skills/acris` | A Claude Code skill that teaches Claude the CLI. |
| `docs/` | [Architecture](docs/ARCHITECTURE.md) and the [release plan](docs/ROADMAP.md). |

## Working on Acris

The repository uses Bun for development. Every package runs from source without a build step.

```bash
bun install
bun run test
bun run desktop
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the full setup, the code rules and the release process. Report a
security problem as [SECURITY.md](SECURITY.md) describes, not in a public issue.

## License

Everything outside `ee/` is licensed under [Apache-2.0](LICENSE) and is free to use, including in production.
Enterprise features will live in `ee/` under a commercial license.
