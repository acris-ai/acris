# Roadmap

This file is the release plan. It lists what the first open-source release ships, what is left before it
is published, and what comes after it. Research notes reflect sources as of November 2026.

## Who it is for

Acris solves one problem first: the auth layer for agents. A team that runs agents has to answer four
questions. Which credentials does an agent use? Which tools may it call? When does it act for a user and
when for itself? Who approved a risky action, and where is the record?

The buyers are security teams, enterprise identity teams, platform engineering teams, AI infrastructure
teams and developers of multi-tenant agent products. The users are the engineers who build the agents, so
the developer path must stay short: one command to create an agent, one line to give it a tool server.

## Release 1 — what ships

Release 1 publishes two packages: `@acrisai/cli` and `@acrisai/agent`. An engineer installs the CLI,
creates agents, runs them and sees them in the desktop app, with no other service. Everything below is
built and tested on Node and Bun.

| Area | What it does |
|---|---|
| Agent package | `new AcrisAgent()` on the AI SDK 7. Every agent serves the `acris.agent/v1` HTTP contract. |
| MCP servers | An agent connects to MCP servers directly through the AI SDK's `createMCPClient`. Each server in the `mcp` setting is an AI SDK transport, so HTTP, SSE and stdio servers work. |
| Standalone CLI | `acris agent create`, `acris agent watch`, start, stop, build, versions and rollback. The CLI drives Docker itself and needs no server. Every command works from any folder. State lives in `~/.acris`. `acris.yaml` names the database and the team server. |
| Standalone agents | Each agent image serves the agent contract with its own HTTP server and runs anywhere Docker runs. |
| Traces | OpenTelemetry spans from the AI SDK. Any OpenTelemetry backend can receive them. The team server keeps them too, but it runs from this repository until it is published. |
| Clients | The `acris` CLI with `--json` on every command, a Claude Code skill, and the desktop app. The app runs the CLI's code itself and needs no server. |
| Install | `npm install -g @acrisai/cli` installs the CLI and the agent package. |

### Limits of release 1

- **No tool rules.** An agent may call every tool of its MCP servers. Nothing records the calls except its
  traces. The gateway closes this gap.
- **MCP keys in the agent.** An agent holds the keys of its MCP servers in its `.env`.
- **One machine.** State is in SQLite in `~/.acris`.
- **Local deploys only.** `acris agent start` runs an image on the local Docker. Pushing to a registry and
  deploying to Kubernetes or a cloud come in release 3.

### Before publishing

1. Create the GitHub repository, and correct its URL in the `package.json` files, the README and
   `.github/ISSUE_TEMPLATE/config.yml` if it is not `acris-ai/acris`. Commit and push. CI then runs.
2. Turn on private vulnerability reporting in the repository settings. `SECURITY.md` points to it.
3. Set the contact address in `CODE_OF_CONDUCT.md`.
4. Add an install test to CI. It packs the CLI and the agent package, installs them from the tarballs, then
   builds and runs an agent in Docker. This catches a package that works in the repository but not after
   `npm install`.
5. Publish 0.1.0 by hand, because npm sets up trusted publishing only for a package that exists. In a
   fresh clone, run `bun install` and `bun run build`, then `npm publish` in `packages/agent`, then in
   `packages/cli`. A fresh clone matters, because `tsc` leaves old files in `dist/`.
6. On npmjs.com, add `.github/workflows/release.yml` as the trusted publisher of both packages. Later
   releases then go through changesets and the release workflow, with no npm token in the repository.
7. Record a short demo: create an agent, give it an MCP server, run it and chat with it in the desktop app.

## Next — the MCP gateway

The gateway is built and tested in `packages/gateway`. It is held back from release 1, so release 1 can
ship without it. It returns with these pieces:

| Area | What it adds |
|---|---|
| Gateway | Its own service with one config file, `gateway.yaml`. It holds the MCP server credentials, so the agent holds only its gateway token. |
| Simple auth | Each agent has a random gateway token. The config stores only its hash. The agent names the user it acts for in the `x-acris-user` header. |
| Policy | Rules in `gateway.yaml` allow, deny or hold a tool call, per agent, user, server and tool. The default is deny. |
| Approvals | A held call waits until a person approves or rejects it in the CLI or the desktop app. |
| Audit log | Every tool call is recorded with agent, user, input, decision, approver and trace id. |
| CLI | `acris gateway start`, `acris gateway token`, `acris mcp add`, `acris audit`, `acris approvals`, `acris approve`, `acris reject`, the gateway line in `acris status`, and `--as <user>` on `chat` and `tool`. |
| Agent | A helper that connects an `mcp` entry through the gateway. It sends the agent's token, the user from `x-acris-user` and the trace id. |
| Desktop app | The gateway on the board and the canvas, its MCP servers, recent tool calls, waiting approvals and an Audit page. |
| Demo | `acris-gateway demo-mcp`, an MCP server with fake support tickets, for trying the gateway without an account. |

Before it ships:

1. Bring back the CLI's gateway setup. It created `gateway.yaml` and the admin token on the first start, and
   it wrote each agent's gateway token into the agent's `.env`.
2. Listen on the `docker0` bridge address on Linux, so agent containers on Docker Engine can reach it.
3. Publish `@acrisai/gateway` and a container image for it.
4. Bring back the desktop gateway views. The app reads the gateway only over its HTTP admin API.
5. Write a threat model.

### The gateway in Rust

The gateway is its own package with a small HTTP surface: `/mcp/:server` for agents, and `/config`,
`/audit` and `/approvals/:id` for admins. A Rust version can replace the TypeScript one without changes to
agents, the CLI or the desktop app. [The gateway README](../packages/gateway/README.md) is the spec for that
port, and its tests use only HTTP, so they can check a port too. A Rust port is planned as an experiment.

### Limits of the first gateway

- **It trusts the stated user.** The agent names the user in the `x-acris-user` header. Nothing proves who
  that user is. A login through an identity provider comes in release 2.
- **Agent tokens do not expire.** A token stays valid until it is replaced.
- **Credentials are per server, not per user.** The user changes which rules apply and what the audit log
  records. The MCP server still receives the one credential from `gateway.yaml`.
- **Only MCP calls are checked.** An agent's own tools and its other outgoing requests bypass the gateway.
  Sandboxes with network rules close this gap.

## Release 2 — real identity

This release turns the local prototype into something a security team can evaluate.

- **Login.** OIDC login for the CLI, the desktop app and the chat endpoint. The gateway then gets a signed
  user token from a verified identity instead of a stated user. SSO and SCIM go in `ee/`.
- **Agent identity.** Short-lived signed agent tokens replace the static ones. The token service can run
  on its own, and the gateway checks tokens with its published public key.
- **Per-user credentials.** The gateway stores one OAuth grant per user and MCP server, and uses it when
  the agent acts for that user. Token exchange (RFC 8693) covers services that trust the same identity
  provider. The token then has an audience for one downstream service.
- **Roles.** Rules can name a group or role from the identity provider, not only a user pattern.
- **Slack.** A Slack app where a user messages an agent. The Slack user id maps to the Acris user, so the
  agent acts for the person who asked. Approval requests arrive as Slack messages with buttons.
- **Agents as tools.** An agent calls another agent through the gateway with the same rules and audit log.
  The canvas then shows edges between agents. A small `@acrisai/client` package calls agents from an app
  with the AI SDK.
- **stdio MCP servers in the gateway.** The gateway starts them as child processes or containers.

## Release 3 — deploy

The plan is under "Deploy" in the research notes: `acris deploy` to a registry and to Kubernetes, a Helm
chart for agents and the gateway, Terraform modules for GCP and AWS, Postgres for state (second `Store`,
`TraceStore` and `AuditStore` implementations, chosen in the YAML files), and `staging` and `prod`
environments.

## Release 4 — AI employees

An AI employee is an agent that works without a person present. It needs four things beyond release 3.

- **Schedules and triggers.** Cron schedules, webhooks and Slack mentions start a run.
- **Sandboxes.** Each run gets an isolated machine with a file system, a shell and network rules. Options
  are Docker with a restricted network locally, and Firecracker or gVisor in the cloud. The network rules
  force all outgoing traffic through the gateway, which closes the main gap of the first gateway.
- **A coding worker.** An agent that runs Claude Code inside a sandbox with the user's own Claude login,
  for tasks that end in a pull request. Commit attribution records which agent wrote which lines.
- **A model gateway.** One endpoint in front of the model providers, with spending limits and rate limits
  per agent and per user.

A demo workspace with several agents that act as one small organization ships with this release.

## Not tied to a release yet

- **Python runtime.** It can ship in any release, because it only has to serve the agent contract.
- **Governance features.** The list waits for client conversations.

# Research notes

## Python runtime

Python agents serve the same agent contract, so the CLI, gateway, server and desktop app need no changes.

Two options exist:

- **Pydantic AI.** Stable. It emits OpenTelemetry spans natively. Its `VercelAIAdapter` streams the AI SDK UI
  message protocol, so `useChat` and AI Elements render a Python agent unchanged. Set `sdk_version=6` or later
  on the adapter for current protocol features.
- **AI SDK for Python.** Vercel's official port is still in public beta (`pip install ai`, Python 3.12+). It
  has an `ai.Agent` class, but no documented OpenTelemetry support yet.

The plan is to start on Pydantic AI and add the AI SDK for Python when it leaves beta. The runtime must also
send OTLP/HTTP JSON, or the server must learn OTLP protobuf, which is the Python SDK's default.

## Deploy

- Local Kubernetes with kind or minikube, and a Helm chart that runs one Deployment per agent version.
- Terraform modules for GKE or Cloud Run on GCP and EKS or ECS on AWS, so no single cloud is required.
- `staging` and `prod` environments use the same version and deployment records as `local`. "What runs in prod"
  and "roll back prod" then work the same way as they do locally today.
- The control plane moves from SQLite to Postgres for state and ClickHouse for spans when a team shares it.

## Identity and the MCP gateway

The gateway builds the first part of this design. The research behind it follows.

Agents need two modes, chosen per call:

1. **Agent acts as itself.** The agent has its own identity and rules. This fits background agents with no
   user present.
2. **Agent acts for a user.** The agent presents a token that names the user as `sub` and the agent as
   `act`, as in OAuth 2.0 Token Exchange (RFC 8693). An IETF draft from February 2026
   (`draft-oauth-ai-agents-on-behalf-of-user`) describes this pattern for agents.

A gateway sits in front of MCP servers. It checks the incoming token, applies policy and adds the
credentials, so secrets stay out of agent code. AWS AgentCore Gateway and agentgateway (which added
RFC 8693, RFC 7523 and Entra on-behalf-of in July 2026) work this way. Passing the user's token straight
through to a server in another trust domain creates a confused-deputy risk. The gateway therefore never
forwards the caller's token, and release 2 adds a correctly scoped token per downstream server.

## Governance

The governance market is moving from documentation tools to runtime enforcement. Common features in 2026:

- **Agent registry.** A versioned inventory of agents with owner, purpose, model, prompts, tools, data
  sources, risk level and approval record. Credo AI now offers agent cards and dependency maps for
  multi-agent systems.
- **Runtime policy.** Rules enforced on live traffic: allowed models, allowed tools per agent, data
  boundaries, spending limits, human approval for risky actions.
- **Audit trail.** Every action tied to an agent version and, when acting for a user, to that user.
- **Framework mapping.** Evidence mapped to the EU AI Act, NIST AI RMF and ISO 42001. Singapore's IMDA
  framework (January 2026) expects each agent to have a verifiable identity and an audit trail. NIST started
  an AI Agent Standards Initiative in February 2026. The EU AI Act timeline for high-risk obligations was under
  political revision in May 2026; check the current legal status before relying on a date.

Acris already owns the three pieces these features need. The registry is the agent folders plus versions. The
gateway is where policy can be enforced. The traces are the audit evidence. Acris can therefore enforce
policy rather than only document it. The open-source core keeps the registry, traces and basic policy.
Enterprise features (SSO, RBAC, audit export, policy packs, approval workflows, framework reports) go in `ee/`.

The exact feature list waits for client conversations.

## Smaller follow-ups

- Package the desktop app.
- OTLP protobuf support in the server.
- Cost per trace from token counts and a model price table.
- Cost per agent and per user from the same price table.
- Rule editing in the desktop app.

## Sources

- [AI SDK for Python](https://vercel.com/docs/ai-gateway/sdks-and-apis/ai-sdk-python) (Vercel)
- [Pydantic AI: Vercel AI data stream protocol](https://pydantic.dev/docs/ai/integrations/ui/vercel-ai/)
- [Langfuse: OpenTelemetry from any language](https://langfuse.com/resources/engineering/opentelemetry-languages)
- [Extending MCP support for Amazon Bedrock AgentCore Gateway](https://aws.amazon.com/blogs/machine-learning/extending-mcp-support-for-amazon-bedrock-agentcore-gateway-2/)
- [Agentgateway adds token exchange, JWT assertion and Entra OBO](https://agentgateway.dev/blog/2026-07-12-agentgateway-token-exchange-jwt-assertion-entra-obo/)
- [AI gateways and user-level OAuth for MCP servers](https://anomity.ai/blog/ai-gateway-oauth-passthrough-mcp/)
- [Advanced authentication and authorization for MCP Gateway](https://developers.redhat.com/articles/2025/12/12/advanced-authentication-authorization-mcp-gateway) (Red Hat)
- [Top AI governance platforms for agentic AI in 2026](https://www.arthur.ai/column/best-ai-governance-platforms-2026) (Arthur)
- [AI agent compliance and governance in 2026](https://futureagi.com/blog/ai-agent-compliance-governance-2026)
- [Best AI governance platforms for enterprises in 2026](https://rencore.com/en/blog/best-ai-governance-platforms-for-enterprises-in-2026/)
