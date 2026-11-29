---
name: acris
description: Create, run, test, version and trace Acris agents (AI SDK agents in Docker) with the `acris` CLI. Use when the user asks to create an agent, run or restart one, chat with it, call one of its tools, check traces, build a new version, roll back, or give an agent an MCP server.
---

# Acris CLI

Acris agents are AI SDK v7 agents served over one HTTP contract and run in Docker. The `acris` CLI
does everything the desktop app does, and it needs no server. Always pass `--json` when you need to read
the result.

## Where things are

- A workspace is a folder of agents, one agent per subfolder, with `acris.yaml` at its root. Commands run
  in the workspace that holds the current folder. `--workspace <dir>` overrides it for one command.
- An agent folder holds `agent.ts` (model, instructions, tools), `package.json` (name, `version`,
  description, dependencies, and the required env vars under `"acris": { "env": [...] }`) and `.env`
  (API keys; never commit it). The agent can import other files from its folder.
- Acris owns the build. Agents have no Dockerfile or server entry. Do not add them. The agent's
  `tsconfig.json` only gives the editor TypeScript settings.
- `npm install -g @acrisai/cli` installs the `acris` command. It needs Docker and Node.js 22.18+ or Bun.
- The CLI keeps versions and deployments in `<workspace>/.acris/acris.db`. Traces need the team's
  optional Acris server, set as `server.url` in `acris.yaml` (or `ACRIS_SERVER_URL`), with its token in
  `ACRIS_SERVER_TOKEN`. Without a server, agents send no traces and `acris traces` says how to set one up.
  Agents pick up a new server URL on their next start.

## Common tasks

```bash
acris new support-bot --description "Answers billing questions" --provider anthropic
acris status --json                              # Docker, agents and server in one snapshot
acris ls --json                                  # status, running version, port, model, tools
acris dev support-bot --watch                    # foreground; reloads on save; Ctrl+C stops
acris start support-bot                          # background; builds changed code first; again to restart
acris stop support-bot
acris chat support-bot "What is my balance?" --json   # {text, toolCalls, traceId}
acris tools support-bot --json
acris tool support-bot getTime --input '{}' --json    # {output, traceId}
acris traces --agent support-bot --json
acris trace <traceId> --json                     # every span with attributes
```

`acris dev` blocks until stopped. To test an agent from a script, run it in the background with
`acris start`, and stop it with `acris stop` when done. After you change the agent's code, run
`acris start` again, so the change runs.

## MCP servers

An agent connects to MCP servers directly. List them in the `mcp` setting of `new AcrisAgent({...})` in
`agent.ts`. Each entry is the `transport` setting of the AI SDK's `createMCPClient`:

```ts
mcp: {
  github: {
    type: "http",
    url: "https://api.githubcopilot.com/mcp/",
    headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` },
  },
},
```

- Tools are named `<server>_<tool>`. Check them with `acris tools <agent> --json`.
- Put each key in the agent's `.env`, and add its name to `"env"` under `"acris"` in `package.json`, so
  `missingEnv` in `acris ls --json` shows when it is missing.
- The agent connects at startup. Restart it with `acris start` after a change to `mcp`.

## Versions

- `acris build --bump patch` creates an immutable version `<semver>-<content hash>` and an image
  `acris/<name>:<version>`. Building the same semver from different code is refused; bump instead.
- `acris start` builds the code when it changed and records a deployment. `acris start --version <v>`
  runs a built version without building.
- `acris versions <agent> --json` shows builds and deployments. `acris rollback <agent>` runs the
  previous deployed version; `--to <v>` picks one.

## Reading traces

Each chat or direct tool call is one trace. The root span is the HTTP request, `POST /v1/chat` or
`POST /v1/tools/:name`. A direct tool call has one `execute_tool <tool>` span under it.
Under a chat, `invoke_agent` holds `step N` spans, and each step holds `chat <model>` (one model call,
with `gen_ai.usage.*` tokens, `gen_ai.input.messages` and `gen_ai.output.messages`) and
`execute_tool <name>` spans (with `gen_ai.tool.call.arguments` and `gen_ai.tool.call.result`).
A span with `status_code` 2 failed; its `status_message` has the error.

## When something fails

- `"<agent>" is not running` — start it with `acris start <agent>` or `acris dev <agent>`.
- `did not become healthy` — the error includes the container logs. A missing API key is the usual cause;
  check `missingEnv` in `acris ls --json` and add the key to the agent's `.env`.
- Docker errors — check that Docker is running (`acris ls --json` shows status `unknown` when it is not).
- `MCP server "<name>" failed` — the agent exited at startup because that server did not answer. Check its
  URL, and that its key is in the agent's `.env`. A server on this machine is at `host.docker.internal`,
  not `localhost`, because the agent runs in a container.
