---
name: acris
description: Create, run, test, version and trace Acris agents (AI SDK agents in Docker) with the `acris` CLI. Use when the user asks to create an agent, run or restart one, chat with it, call one of its tools, check traces, build a new version, roll back, or give an agent an MCP server.
---

# Acris CLI

Acris agents are AI SDK v7 agents served over one HTTP contract and run in Docker. The `acris` CLI
does everything the desktop app does, and it needs no server. Always pass `--json` when you need to read
the result.

Commands are grouped: `acris agent <command> [agent]` and `acris trace <command>`. Run a group with no
command, such as `acris agent --json`, to list its commands. An error about a command's arguments carries
`usage`, `arguments`, `options` and `examples`. Where the agent is unknown or missing, `agents` lists the
known names. Read them and retry.

## Where things are

- Every command works from any folder. Acris keeps the list of agent folders in `~/.acris` (or
  `ACRIS_HOME`). Inside an agent folder, commands need no agent name. Elsewhere, pass the name.
  `acris agent create <name>` creates `./<name>` and puts it on the list. `acris agent add <folder>` puts an
  existing agent folder on the list, so commands and the desktop app find it. Given a folder of agents, it
  adds each one.
- An agent folder holds `agent.ts` (model, instructions, tools), `package.json` (name, `version`,
  description, dependencies, and the required env vars under `"acris": { "env": [...] }`) and `.env`
  (API keys; never commit it). The agent can import other files from its folder.
- Acris owns the build. Agents have no Dockerfile or server entry. Do not add them. The agent's
  `tsconfig.json` only gives the editor TypeScript settings.
- `npm install -g @acrisai/cli` installs the `acris` command. It needs Docker and Node.js 22.18+ or Bun.
- The CLI keeps versions and deployments in `~/.acris/acris.db`. Traces need the team's optional Acris
  server, set as `server.url` in `~/.acris/acris.yaml` or a project `acris.yaml` above the agent (or
  `ACRIS_SERVER_URL`), with its token in
  `ACRIS_SERVER_TOKEN`. Without a server, agents send no traces and `acris trace ls` says how to set one up.
  Agents pick up a new server URL on their next start.

## Common tasks

```bash
acris agent create support-bot --description "Answers billing questions" --provider anthropic --json
acris status --json                                   # Docker, agents and server in one snapshot
acris agent ls --json                                 # status, running version, port, model, tools, folder
acris agent watch support-bot --json                  # background; reloads on every save
acris agent start support-bot --json                  # background; builds changed code first; again to restart
acris agent stop support-bot --json
acris agent chat support-bot -m "What is my balance?" --json    # {text, toolCalls, traceId}
acris agent tools support-bot --json
acris agent call support-bot --tool getTime --input '{}' --json # {output, traceId}
acris trace ls --agent support-bot --json
acris trace show <traceId> --json                     # every span with attributes
```

Without `--json` or `--detach`, `acris agent watch` stays in the foreground until Ctrl+C. With either one it
returns once the agent runs, and the agent keeps reloading on every save. Stop it with `acris agent stop` when
done. An agent started with `acris agent start` runs a built version, so run `start` again after a change.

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

- Tools are named `<server>_<tool>`. Check them with `acris agent tools <agent> --json`.
- Put each key in the agent's `.env`, and add its name to `"env"` under `"acris"` in `package.json`, so
  `missingEnv` in `acris agent ls --json` shows when it is missing.
- The agent connects at startup. In watch mode a save reconnects it. Otherwise run `acris agent start` again.

## Versions

- `acris agent build --bump patch` creates an immutable version `<semver>-<content hash>` and an image
  `acris/<name>:<version>`. Building the same semver from different code is refused; bump instead.
- `acris agent start` builds the code when it changed and records a deployment.
  `acris agent start --version <v>` runs a built version without building.
- `acris agent versions <agent> --json` shows builds and deployments. `acris agent rollback <agent>` runs the
  previous deployed version; `--to <v>` picks one.

## Reading traces

Each chat or direct tool call is one trace. The root span is the HTTP request, `POST /v1/chat` or
`POST /v1/tools/:name`. A direct tool call has one `execute_tool <tool>` span under it.
Under a chat, `invoke_agent` holds `step N` spans, and each step holds `chat <model>` (one model call,
with `gen_ai.usage.*` tokens, `gen_ai.input.messages` and `gen_ai.output.messages`) and
`execute_tool <name>` spans (with `gen_ai.tool.call.arguments` and `gen_ai.tool.call.result`).
A span with `status_code` 2 failed; its `status_message` has the error.

## When something fails

- `"<agent>" is not running` — start it with `acris agent watch <agent> --json` or `acris agent start <agent>`.
- `There is no agent named` — the error's `agents` field lists the names. A folder Acris does not know yet
  needs `acris agent add <folder>`.
- `did not become healthy` — the error includes the container logs. A missing API key is the usual cause;
  check `missingEnv` in `acris agent ls --json` and add the key to the agent's `.env`.
- `<KEY> is missing. Add it to the agent's .env file, then restart the agent.` — add the key, then run
  `acris agent watch` or `acris agent start` again. The agent reads `.env` only when it starts, in watch mode too.
- Docker errors — check that Docker is running (`acris agent ls --json` shows status `unknown` when it is not).
- `MCP server "<name>" failed` — the agent exited at startup because that server did not answer. Check its
  URL, and that its key is in the agent's `.env`. A server on this machine is at `host.docker.internal`,
  not `localhost`, because the agent runs in a container.
