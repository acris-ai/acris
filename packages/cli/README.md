# @acrisai/cli

The `acris` command. It creates, builds, runs, versions and rolls back AI agents written with the
[AI SDK](https://ai-sdk.dev). It drives Docker itself, so it needs no server.

You need Docker and Node.js 22.18 or later.

```bash
npm install -g @acrisai/cli

acris agent create hello-agent
echo "ANTHROPIC_API_KEY=sk-ant-..." >> hello-agent/.env
acris agent watch hello-agent
```

In a second terminal:

```bash
acris agent chat hello-agent -m "What time is it?"
acris agent start hello-agent      # in the background; builds the code first when it changed
```

`acris status` shows Docker, every agent and the server in one view.

Type `acris` to see the command groups, and `acris agent` to see the agent commands. A command with a
missing or wrong argument prints its usage and examples, and with `--json` it returns them as fields.

Every command works from any folder. The CLI keeps the list of agents, their versions and deployments in
`~/.acris/acris.db`, and its settings in `~/.acris/acris.yaml`. `acris trace ls` reads the team's Acris
server, at the URL that `server.url` in `acris.yaml` names. Every command accepts `--json`.

The package also exports the agent code the CLI runs, `AgentService`, and the status snapshot,
`inspectInfra()`, for tools that build on them, such as the Acris desktop app.

Acris is licensed under Apache-2.0.
