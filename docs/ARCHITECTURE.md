# Architecture

Acris has four parts. Each one runs on its own, and they talk to each other only over HTTP.

| Part | Where it runs | Needs | Code |
|---|---|---|---|
| `acris` CLI | The developer's machine | Docker | `packages/cli` |
| Agent image | Docker, Kubernetes or any container platform | Its env vars | `packages/agent` |
| MCP gateway | One process, next to the agents | One YAML file | `packages/gateway` |
| Acris server | One shared host for the team, optional | A token when it is shared | `packages/server` |

The first release publishes the CLI and the agent package. The gateway and the server stay in this
repository until they are ready, and nothing in the CLI or the agent depends on them.

The desktop app (`apps/desktop`) runs the CLI's code inside its own process, so it needs no server. It is
one more way to drive that code, next to the `acris` command.

![Acris architecture: on each engineer's machine, the CLI and the desktop app build and run agent containers in Docker through the same code; agents call the model provider and their MCP servers directly; when acris.yaml names the team's Acris server, agents send their traces there](architecture.svg)

## What runs where

Each engineer runs the CLI or the desktop app on their own machine. Agents, versions and deployments live
on that machine, in `~/.acris`. A team shares two things:

- The repository in git: the agent folders and, optionally, a project `acris.yaml` with the server URL.
- The Acris server, at the URL in `acris.yaml`. It keeps every engineer's traces in one place.

Without a server, every engineer can still create, build, run and chat with agents. The agents then send
no traces. Teammates see each other's agents only once the agents run in a shared environment. That is
planned with Terraform, as [Environments](#environments) describes.

The diagram shows two flows. Letters follow `acris agent start`:

- **a.** The CLI builds the image and starts the container with the `docker` CLI.
- **b.** It records the version and the deployment in the database in `~/.acris`.

Numbers follow one chat message that makes one MCP tool call:

1. A client sends the message to the agent's `POST /v1/chat`. `acris agent chat` calls the container directly.
   The desktop app goes through its main process, which adds the agent's API key.
2. The agent calls the model provider. The provider key comes from the agent's `.env`.
3. The model asks for an MCP tool. The agent calls the MCP server directly, with the headers that
   `agent.ts` sets. The keys come from the agent's `.env`.
4. When `acris.yaml` names the team's server, the container sends its trace spans there about half a
   second after the reply ends. Without a server, it sends none.

## Agent image

An agent is a folder with `agent.ts` and `package.json`. `agent.ts` creates an `AcrisAgent` from
`@acrisai/agent` and exports it. `AcrisAgent` wraps an AI SDK `ToolLoopAgent` and keeps the details
Acris needs: name, description, model and MCP servers. The name, version and description come from
`package.json`. The `"acris"` key there lists the env vars the agent needs, and it also marks the folder as
an agent.

The agent folder has no Dockerfile or server entry, so the user never sees Docker. Its `tsconfig.json`
only gives the editor TypeScript settings. The CLI
builds every TypeScript agent with one Dockerfile, `packages/cli/templates/agent-ts/Dockerfile`. The agent
folder is the build context. The Dockerfile writes a server entry that imports `agent.ts` and calls
`serve()`.

The image is a standard OCI image with its own HTTP server and health check. It needs nothing from Acris
at run time, so it can be pushed to any registry and run on Kubernetes, Cloud Run or ECS.

The container's API is the **agent contract** (`acris.agent/v1`). Every other part of Acris depends only on
this contract and never on the agent's code. A Python runtime can therefore be added later by serving the
same five routes.

| Route | Behavior |
|---|---|
| `GET /health` | Returns `{ status: "ok" }`. Never needs auth. |
| `GET /v1/agent` | The manifest: contract, name, description, version, git sha, runtime, model, tools. |
| `POST /v1/chat` | Takes `{ messages: UIMessage[] }` and returns the AI SDK UI message stream (SSE). The `start` chunk carries `messageMetadata.traceId`. |
| `GET /v1/tools` | Each tool's name, description and JSON Schema input. |
| `POST /v1/tools/:name` | Validates the body against the tool's zod schema, runs the tool and returns `{ output, traceId }`. |

The container reads its configuration from env vars, so one image runs anywhere:

| Variable | Effect |
|---|---|
| `PORT` | Listen port. Default 8080. |
| `ACRIS_API_KEY` | When set, `/v1/*` requires `Authorization: Bearer <key>`. |
| `ACRIS_CORS_ORIGINS` | Comma-separated browser origins. Default allows localhost and the packaged desktop app. |
| `ACRIS_AGENT_NAME`, `ACRIS_AGENT_DESCRIPTION` | Set by the image build from `package.json`. `AcrisAgent` uses them when the agent sets no name. |
| `ACRIS_AGENT_VERSION`, `ACRIS_GIT_SHA` | Set by the image build. Reported in the manifest and on spans. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Where spans go. When it is unset, the agent sends no traces. |
| `OTEL_EXPORTER_OTLP_HEADERS` | Headers sent with the spans, such as the server's token. |

### MCP servers

The `mcp` setting maps a server name to an AI SDK MCP transport: `{ type: "http" | "sse", url, headers }`
or a transport object, such as the AI SDK's stdio transport. At startup, `serve()` opens one
`createMCPClient` per server and adds its tools as `<server>_<tool>`. It closes the clients on shutdown.

An agent whose MCP server does not answer at startup exits with an error that names the server. It does
not start without the tools.

## CLI

The CLI does all agent work itself. It runs the `docker` CLI directly and keeps its data in a SQLite file.
It calls the server only for `acris trace ls` and `acris trace show`, which read the team's traces.

`packages/cli/src/main.ts` defines the commands with Commander, which also builds the help and checks the
arguments. The agent code lives in `packages/cli/src/agents.ts` as `AgentService`. The desktop app imports the same
class, so the app and the CLI behave the same.

| File in `packages/cli/src` | Contents |
|---|---|
| `main.ts` | The `acris` command. Each command parses its arguments, calls `AgentService` and prints the result. |
| `agents.ts` | `AgentService`: create, build, start, stop, roll back and inspect agents. |
| `home.ts` | The Acris home folder, `~/.acris` or `ACRIS_HOME`. |
| `agent-config.ts` | Reading and writing an agent's `package.json` settings and its `.env`, and finding agent folders. |
| `scaffold.ts` | Creating an agent folder from the template. |
| `install.ts` | Installing an agent's dependencies, and packing `@acrisai/agent` in the repository. |
| `versioning.ts` | Semver bumps and the content hash that makes each version immutable. |
| `config.ts` | Reading and editing `acris.yaml`, and finding the one that applies to a folder. |
| `docker.ts`, `process.ts`, `ports.ts` | Running `docker` and other commands, and checking host ports. |
| `store.ts`, `sqlite-store.ts` | The `Store` interface and its SQLite implementation. |
| `server.ts`, `client.ts`, `infra.ts` | Reaching the team's server and the agents, and the status snapshot. |
| `files.ts`, `paths.ts`, `format.ts`, `traces.ts` | File helpers, the paths of the shipped templates, and terminal output. |

Each `AgentService` method that needs Docker checks it first. When Docker is not installed, not running or not
reachable by this user, the method fails with the step to take. The desktop app gets that error as HTTP 503.

### Home and agent folders

Acris keeps what belongs to this computer in one folder, as Claude Code does with `~/.claude`. It is
`~/.acris`, or `ACRIS_HOME` when that is set:

```
~/.acris/
  acris.yaml             the user's settings: where the database is, and a default server URL
  acris.db               agent folders, versions, deployments, host ports and manifests (SQLite)
  empty/                 the empty build context for agents that use @acrisai/agent from npm
```

An agent folder can be anywhere:

```
<agent>/agent.ts, package.json, tsconfig.json, .env, .gitignore
```

The database lists the agent folders, so every command works from any folder, as `docker` does. `acris agent
create` adds the folder it creates. `acris agent add <folder>` adds an existing agent, or every agent in a
folder of agents. A command run inside an agent folder adds that folder too. `acris agent remove` forgets a folder and
leaves its files. The list holds only paths. The name and settings come from the folder's `package.json`
each time, so a rename needs no step. A folder that was moved or deleted drops out of `acris agent ls` until it
is added again. Two folders cannot hold agents with the same name, because commands find agents by name.

An agent's `package.json` depends on `@acrisai/agent` from npm, at the version of the CLI that created it.
A CLI that runs from the Acris repository writes a different dependency. It points at `@acrisai/agent`
packed from the repository's sources into `.acris/agent-package/` next to the agent folder, so a change to
the package reaches the agent before it is on npm.

### Configuration: `acris.yaml`

```yaml
database:
  driver: sqlite
  path: acris.db
server:                   # optional
  url: https://acris.example.com
```

There are two levels, like Claude Code's settings. `~/.acris/acris.yaml` is the user's. The CLI writes a
commented default there on first use, and only this file's `database` section counts. A project can commit
an `acris.yaml` in a folder above its agents, so every engineer gets the same server URL. For an agent,
the nearest `acris.yaml` at or above its folder names the server, and the user's file is the fallback.
The desktop app's settings page writes `server.url` in the user's file, and keeps the file's comments.

`ACRIS_SERVER_URL` overrides `server.url`. The server's token never goes in this file. It comes from
`ACRIS_SERVER_TOKEN`, or from the desktop app's settings, which keep it in a file that only the user can
read. The code that reads both is in `packages/cli/src/server.ts`.

The CLI and the app read `acris.yaml` each time they start an agent. A new server URL therefore applies
from the next start.

### Storage

The CLI's data goes through the `Store` interface in `packages/cli/src/store.ts`. The SQLite file runs in
WAL mode with a busy timeout, so the CLI and the desktop app can use it at the same time.

The server keeps traces in its own database, through `TraceStore` in `packages/server/src/trace-store.ts`.
It defaults to `~/.acris/server.db` on the server's host.

The methods are async, so a database with a network client can implement them. Adding Postgres takes a
`PostgresStore` and a `PostgresTraceStore`, a `"postgres"` case in `openStore()` and `openTraceStore()`,
and the new driver name in the check in `config.ts`. Nothing else talks to the database directly.

| Table | Owner | Contents |
|---|---|---|
| `versions` | CLI | One row per build: semver, content hash, git sha, image tag. |
| `deployments` | CLI | Append-only log of start, rollback and stop actions per environment. |
| `kv` | CLI | Host port assignments and last-seen manifests. |
| `spans` | Server, in its own database | Every span received over OTLP, with agent, version, model and tokens pulled out for queries. |

### Docker

The CLI drives the `docker` CLI rather than the Engine API, so it works the same with Docker Desktop,
OrbStack and Colima. Containers are named `acris-<agent>` (release) or `acris-<agent>-watch` (watch mode) and carry
`ai.acris.*` labels. The CLI reads the running version from those labels, so its status reflects what
Docker actually runs.

Before each build the CLI installs the agent's dependencies with Bun, or with npm when Bun is not installed.
A second build context named `agent-package` carries the packed `@acrisai/agent`. For an agent that uses
it, the context is the `.acris/agent-package` folder next to the agent. For any other agent it is an empty
folder in `~/.acris`. For such an agent the CLI repacks the package
first. When the
lockfile does not have the new tarball's checksum, the install runs with `--force`, because a plain install
keeps the old one.

Each agent gets a host port on 127.0.0.1, from 8100 up. It keeps that port across restarts, so its URL
stays the same. When another program listens on it, the next start moves the agent to the next free port.
`"acris": { "port": 8200 }` in the agent's `package.json` fixes the port instead. A start then fails when
that port is taken. Inside the container the agent always listens on 8080.

`acris agent watch` mounts the agent folder read-only over `/app/agent`. An anonymous volume keeps the
image's Linux `node_modules` in place of the host's.

The container gets the agent's `.env` as `-e KEY` arguments, with the values in the docker client's
environment. They never appear in process arguments or in the image.

When a server is set for the agent's folder, the CLI also sets `OTEL_EXPORTER_OTLP_ENDPOINT` to its URL and
`OTEL_EXPORTER_OTLP_HEADERS` to its token. Inside a container, `127.0.0.1` is the container itself, so a
server URL on `localhost` or `127.0.0.1` becomes `host.docker.internal`. Without a server, the CLI sets
neither, and the agent sends no traces. A value in the agent's `.env` wins in both cases.

### Versions and rollback

A version is `<version from package.json>-<hash of the build context>`, for example `0.3.1-a1b2c3d`.
The hash covers every file in the agent folder except `node_modules` and dotfiles such as `.env`. It
also covers the shared Dockerfile. It skips the `version` field in `package.json`, so a bump alone does
not change it. The same code always gets the same version. Building an existing semver from different
code is refused, so a version number always means one image.

A deployment records that an environment runs a version. Rollback runs the previous deployed version and
appends a new `rollback` record. Nothing is deleted.

`acris agent start` and the app's Start button build first, with the patch number bumped when the code changed.
Unchanged code reuses its image, so a start after an edit always runs the edit. Watch mode, `acris agent
watch` or the app's "Start in watch mode", runs the folder itself and creates no version.

### Environments

An environment is a place where agents run. Today the only one is `local`, the Docker on this machine.
Three things already carry the environment's name:

- Each deployment row records the environment it went to.
- `inspectInfra()` in `packages/cli/src/infra.ts` returns a list of environments.
- The desktop canvas draws one zone per environment around its agents.

A cluster or cloud that Terraform creates becomes one more environment. The plan adds code that runs an
image there and reads back its state, and adds the environment to `inspectInfra()`. Versions, deployments,
rollback and the desktop views keep their shape. Until then, `AgentService` drives the local Docker directly.

### Status

`acris status` prints one snapshot of this computer: Docker, each agent and the server. `inspectInfra()`
builds it. The desktop app draws the same snapshot. The snapshot finds each part on its own. It asks Docker for the agent containers.
For the server, it reads one trace with the token, so it reports a wrong URL and a wrong token
separately. Without a server, the snapshot shows the server as not set up, which is a normal state.

## MCP gateway

The gateway is its own service in `packages/gateway`. It runs as one process with one config file,
`gateway.yaml`, and keeps its audit log in its own database. It does not know about agent folders, the CLI or
the server. [Its README](../packages/gateway/README.md) is the full reference: config, HTTP API, the rule
algorithm and what a port to another language must keep.

The gateway is not in the first release. The `acris` command has no gateway commands, and the agent package
has no gateway code. [The roadmap](ROADMAP.md#the-mcp-gateway) lists what returns with it.

### How agents reach it

`acris-gateway gateway.yaml` runs it on `127.0.0.1:4200`. From this repository, run
`bun run gateway <path to gateway.yaml>`. Agent containers reach it at `http://host.docker.internal:4200`.

To an agent, the gateway is one more MCP server. Each server in `gateway.yaml` has its own path, and the
agent sends its gateway token:

```ts
mcp: {
  tickets: {
    type: "http",
    url: `${process.env.ACRIS_GATEWAY_URL}/mcp/tickets`,
    headers: { Authorization: `Bearer ${process.env.ACRIS_GATEWAY_TOKEN}` },
  },
},
```

The agent never learns the real address or key of an MCP server.

### Simple auth

Each agent has a random token. `gateway.yaml` stores only its SHA-256 hash, so the file holds no secrets.
`acris-gateway token` prints a new token and its hash.

An admin token opens the audit and approval API.

The gateway takes the user an agent acts for from the `x-acris-user` header, and trusts it. The agent
package does not send that header yet, so a rule with `user` does not match. Signed user tokens and OIDC
replace this later.

### One tool call

1. The gateway hashes the bearer token and finds the agent. An unknown token gets a 401.
2. For `tools/call`, it applies the rules and writes an audit row. A denied call returns an MCP tool
   error, so the model reads the reason and can continue. A call with the effect `approve` is stored as
   `pending`, and the request waits until a person settles it or five minutes pass.
3. It drops the agent's `Authorization` header, adds the server's headers and forwards the request.
4. For `tools/list`, it removes the tools the agent may not call, so the model never sees them.

## Acris server

The server is optional, and it does one job. It keeps the traces that agents send, so the whole team reads
them in one place. A team deploys one server and puts its URL in `acris.yaml`.

| Route | Purpose |
|---|---|
| `POST /v1/traces` | Receives OTLP/HTTP JSON spans from agents. |
| `GET /api/traces` | The newest traces, optionally for one agent. `acris trace ls` and the desktop app read it. |
| `GET /api/traces/:id` | Every span of one trace. |
| `GET /api/health` | Liveness check. Never needs the token. |

Every response carries the server's version in the `x-acris-version` header.

```bash
acris-server                                          # 127.0.0.1:4100, traces in ~/.acris/server.db
ACRIS_SERVER_TOKEN=... acris-server --host 0.0.0.0    # a server the team shares
```

It also runs as `bun run server` in the repository. `--port`, `--host` and `--database` set where it
listens and where it keeps the traces. `ACRIS_PORT`, `ACRIS_HOST` and `ACRIS_DATABASE` do the same.

### Who can reach it

By default the server listens on `127.0.0.1`, so other machines cannot reach it. On Linux it also listens
on the Docker bridge IP, so containers on the same machine can send traces.

With `ACRIS_SERVER_TOKEN` set, every route except `/api/health` needs `Authorization: Bearer <token>`. The
server refuses to listen on any other address without a token, because anyone on that network could read
the traces otherwise. The token travels in plain text over HTTP, so a shared server belongs behind HTTPS.

### Traces

`@acrisai/agent` writes almost no spans itself. Three standard pieces produce them:

- `@hono/otel` creates an HTTP server span for `POST /v1/chat` and `POST /v1/tools/:name`. Its trace id
  exists before the first chunk, so the reply can carry it. Health checks and manifest reads get no span.
- The AI SDK's OpenTelemetry integration (`@ai-sdk/otel`) creates the agent, step, model-call and tool
  spans, following the GenAI semantic conventions.
- The AI SDK traces tools only inside a model call. A direct tool call therefore gets one hand-written
  `execute_tool <tool>` span with the same attributes.

`@acrisai/agent` exports spans over OTLP/HTTP JSON. The exporter reads the standard `OTEL_EXPORTER_OTLP_*` env
vars, so a container can send traces to Langfuse or Datadog instead. With a server, the CLI sets
`OTEL_BSP_SCHEDULE_DELAY=500`, so traces appear half a second after a call.

A chat produces this tree:

```
POST /v1/chat                    HTTP server span from @hono/otel
└─ invoke_agent <agent>          AI SDK agent run: gen_ai.input/output.messages
   ├─ step 1
   │  ├─ chat <model>            one model call: gen_ai.input/output.messages, gen_ai.usage.*
   │  └─ execute_tool <tool>     gen_ai.tool.call.arguments / result
   └─ step 2
      └─ chat <model>
```

A direct tool call produces `POST /v1/tools/:name` with one `execute_tool <tool>` span under it.

The HTTP span ends when the response starts, before a streamed reply finishes. The trace list therefore
takes a trace's end time from its last span, and its name, input and output from the first
`invoke_agent` or `execute_tool` span. Token totals add up only the `chat` spans, because `invoke_agent`
repeats the same usage.

## Desktop app

The app is Electron with a Vite and React renderer. The UI uses shadcn components, including the shadcn
sidebar, and AI Elements for chat. TanStack Router holds the pages and TanStack Query holds server data.
The router uses hash history, because the packaged app loads `index.html` from `file://`.

The pages are:

| Page | What it shows |
|---|---|
| Board | The state of each part as tiles: agents, the server, Docker, model providers and recent traces. |
| Command center | The same parts on a canvas, with the links between them. A click opens a panel with details and actions. |
| Traces | Traces as span trees. |
| Settings | The folder for new agents, adding existing agents, and the team server's URL and token. |

An agent's panel has tabs for its overview, chat, tools, traces, versions and logs. The expand button widens
the panel over the view, for a longer chat or log.

The board and the command center draw `GET /api/infra`, which the app polls every two seconds. For an
agent in watch mode, the snapshot reads the agent's manifest again each time, because a save reloads the code
inside the same container. A changed tool therefore shows in the app within a poll. A switch in their top bar shows a demo platform
instead, from `features/command-center.tsx`. It keeps the planned design in view until real data covers it.

### The app's own API

The main process serves the app's API on the `acris://local` scheme. `apps/desktop/src/main/local-api.ts`
builds it as a Hono app on top of the CLI library: `AgentService` and `inspectInfra()`.
The window calls it with `fetch`, so streamed chat, logs and build progress work as they would over HTTP.
The scheme opens no port, so no other program and no website can call it.

The main process also opens folders and editors, starts Docker Desktop, and remembers the folder for new
agents and the server token in `settings.json` in Electron's per-user app data folder. That file is readable only by the
user.

The parts of the app that need the team's server say so where they appear. The traces page and the server
panel explain what the server does and link to Settings. A wrong URL or token shows what to fix instead of
an error code. Everything else works the same with or without a server.

The traces routes of the app's API pass the call to the team's server and add the token. The token
therefore stays in the main process and never reaches the window.

## Security model

Acris 0.1 is a development tool that each engineer runs on their own machine. It has an optional shared
trace server with one token.

What it protects:

- The desktop app's API opens no port, so other programs and websites cannot call it.
- Other machines cannot reach a server that has no token, because it listens on loopback only.
- A server that listens on the network needs its token on every route except `/api/health`.
- The server's token never lands in `acris.yaml` or in the window of the desktop app.

What it does not protect:

- **Other local processes.** Any process on the machine can read the traces of a local server that has
  no token. Do not run Acris on a shared machine.
- **One token for the whole team.** Everyone with the server's token reads every trace, and the token sits
  in each agent container's env. Per-user access to traces comes later.
- **Tool calls.** Nothing checks which tools an agent calls or records the calls, except its traces.
  The gateway does that once it is released.
- **MCP keys in the agent.** An agent holds the keys of its MCP servers in its `.env`. With the gateway,
  the agent holds only its gateway token.
- **Keys at rest.** `.env` files are plain files. Each agent's `.gitignore` excludes `.env`.

[The roadmap](ROADMAP.md) lists when each limit is planned to close.
