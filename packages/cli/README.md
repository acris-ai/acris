# @acrisai/cli

The `acris` command. It creates, builds, runs, versions and rolls back AI agents written with the
[AI SDK](https://ai-sdk.dev). It drives Docker itself, so it needs no server.

You need Docker and Node.js 22.18 or later.

```bash
npm install -g @acrisai/cli

mkdir ~/agents && cd ~/agents
acris new hello-agent
cd hello-agent
echo "ANTHROPIC_API_KEY=sk-ant-..." >> .env
acris dev --watch
```

In a second terminal:

```bash
acris chat hello-agent "What time is it?"
acris start                        # in the background; builds the code first when it changed
```

`acris status` shows Docker, every agent and the server in one view.

The CLI keeps versions and deployments in `<workspace>/.acris/acris.db`. `acris traces` reads the team's
Acris server, at the URL that `server.url` in `acris.yaml` names. Run `acris --help` for every
command. Every command accepts `--json`.

The package also exports the agent code the CLI runs, `AgentService`, and the status snapshot,
`inspectInfra()`, for tools that build on them, such as the Acris desktop app.

Acris is licensed under Apache-2.0.
