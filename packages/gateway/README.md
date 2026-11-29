# @acrisai/gateway

The Acris MCP gateway. Agents call MCP servers through it instead of directly. For every tool call it
checks which agent is calling, applies the rules in one YAML file, adds the MCP server's credentials and
writes an audit row. A rule can also hold a call until a person approves it.

The gateway is one process with one config file. It does not need the Acris server or the CLI.
It is not on npm yet. The first Acris release publishes only the CLI and the agent package.

This README is the full reference. It also serves as the spec for other implementations, such as a
port to Rust. [Porting](#porting) lists what a port must keep.

## Run it

Run it with a config file. From this repository:

```bash
bun run gateway path/to/gateway.yaml
```

Once the package is published, `npx @acrisai/gateway gateway.yaml` does the same.
`acris-gateway token` prints a new token and the SHA-256 hash to put in the config.
`acris-gateway demo-mcp` runs a demo MCP server with fake support tickets on `127.0.0.1:4300`.

In Kubernetes or another container platform, run the same command in a Node 22 image. Mount the config
file and pass the upstream keys as environment variables. Set `host: 0.0.0.0` in the config so other pods
can reach it. A published container image will come with the first npm release.

Agents find the gateway through two environment variables:

| Variable | Value |
|---|---|
| `ACRIS_GATEWAY_URL` | The gateway's base URL, for example `http://acris-gateway:4200`. |
| `ACRIS_GATEWAY_TOKEN` | The agent's token. |

An agent reaches the gateway as one more MCP server, with one path per server in the config:

```ts
mcp: {
  tickets: {
    type: "http",
    url: `${process.env.ACRIS_GATEWAY_URL}/mcp/tickets`,
    headers: { Authorization: `Bearer ${process.env.ACRIS_GATEWAY_TOKEN}` },
  },
},
```

## Config

```yaml
host: 127.0.0.1
port: 4200

database:
  driver: sqlite
  path: .acris/gateway.db

admin:
  token_sha256: "<sha256 of the admin token>"

agents:
  support:
    token_sha256: "<sha256 of the agent's token>"

servers:
  tickets:
    url: http://127.0.0.1:4300/mcp
    headers:
      Authorization: Bearer ${TICKETS_API_KEY}

rules:
  - { agent: support, server: tickets, tools: ["get_*"], effect: allow }
  - { agent: support, user: "*@example.com", server: tickets, tools: [close_ticket], effect: allow }
  - { agent: "*", server: tickets, tools: [refund_ticket], effect: approve }
```

| Key | Meaning | Default |
|---|---|---|
| `host`, `port` | Where the gateway listens. | `127.0.0.1`, `4200` |
| `database.path` | The SQLite file for the audit log. A relative path starts at the config file's folder. | `.acris/gateway.db` |
| `admin.token_sha256` | Hex SHA-256 of the admin token. When it is empty, the admin API is off. | empty |
| `agents.<name>.token_sha256` | Hex SHA-256 of that agent's token. | none |
| `servers.<name>.url` | The upstream MCP server, Streamable HTTP transport. | required |
| `servers.<name>.headers` | Headers added to every upstream request. `${VAR}` is replaced with a variable. | none |
| `rules` | The list of rules. See [Rules](#rules). | `[]` |

The gateway reads `host`, `port` and `database` once, at start. It reads `admin`, `agents`, `servers` and
`rules` on every request, so a change to them applies without a restart.

`${VAR}` values come from the process environment, then from a `.env` file next to the config file. The
environment wins. A missing variable fails the request with a 500 that names it.

## Tokens

The config stores only SHA-256 hashes, so it holds no secrets and can be committed. A token is any string.
The gateway compares hashes in constant time.

```bash
npx @acrisai/gateway token
# token:        acris_…
# token_sha256: 3f2a…
```

There are two kinds:

- **Agent token.** It identifies one agent on `/mcp/*`. The agent sends it as `Authorization: Bearer <token>`.
- **Admin token.** It opens `/config`, `/audit` and `/approvals/*`.

This is simple auth. The agent states the user it acts for in the `x-acris-user` header, and the gateway
trusts it. Signed user tokens replace this later.

## HTTP API

| Route | Auth | Behavior |
|---|---|---|
| `GET /health` | none | `{ "ok": true, "version": "0.1.0" }` |
| `POST`, `GET`, `DELETE /mcp/:server` | agent token | The MCP proxy. See [One MCP request](#one-mcp-request). Optional header `x-acris-user`. |
| `GET /config` | admin token | `{ agents: string[], servers: [{ name, url, headers: string[] }], rules }`. Header values are left out. |
| `GET /audit?agent=&decision=&limit=` | admin token | `{ audit: AuditRow[] }`, newest first. `limit` defaults to 50. `decision=pending` lists waiting approvals. |
| `POST /approvals/:id` | admin token | Body `{ decision: "approved" \| "rejected", by?: string }`. Returns the updated `AuditRow`, or 404 when the call is unknown or already settled. |

Errors are JSON: `{ "error": "<message>" }`.

| Status | When |
|---|---|
| 400 | A batched JSON-RPC request, or a bad approval decision. |
| 401 | A missing or unknown token. |
| 403 | The admin API is off because `admin.token_sha256` is empty. |
| 404 | An unknown MCP server name, or an approval that is not pending. |
| 500 | A missing `${VAR}`, or another error inside the gateway. |
| 502 | The upstream MCP server cannot be reached. |

## One MCP request

1. Hash the bearer token and find the agent whose `token_sha256` matches. No match returns 401.
2. Find the server by the `:server` path segment. An unknown name returns 404.
3. Parse a POST body as JSON-RPC. A JSON array (a batch) returns 400. A body that is not JSON passes through.
4. For `tools/call`, decide the call with the rules and write an audit row (see below). When the decision is
   not to forward, reply with a JSON-RPC result `{ content: [{ type: "text", text: <reason> }], isError: true }`
   and HTTP 200. The model reads the reason as a tool error and can continue.
5. Build the upstream headers. Copy only `content-type`, `accept`, `mcp-session-id`, `mcp-protocol-version`
   and `last-event-id` from the agent's request. Add the server's configured headers. The agent's
   `Authorization` header never goes upstream.
6. Send the request with the same method and body to the server's `url`.
7. For a successful `tools/list`, read the reply and remove each tool the agent may not see (see
   `canList` below). The reply can be JSON or SSE. For SSE, take the `data:` line whose JSON-RPC `id`
   matches the request. Return the filtered reply as JSON with the upstream `mcp-session-id`.
8. For anything else, stream the upstream body back with its status, `content-type`, `cache-control` and
   `mcp-session-id`.

## Rules

A rule has `effect` (`allow`, `deny` or `approve`) and optional `agent`, `user`, `server` and `tools`.
Each is a pattern where `*` matches any text, including none. Every other character matches itself. A
missing field matches everything.

A rule matches a call when all of these hold:

- `agent` matches the calling agent's name.
- `server` matches the server name.
- At least one entry in `tools` matches the tool name. A missing `tools` matches every tool.
- If the rule has `user`, the call has a user and `user` matches it. A rule with `user` never matches a
  call without a user.

`decide(rules, call)` collects the effects of all matching rules. `deny` wins, then `approve`, then
`allow`. No match means `deny`.

`canList(rules, agent, server, tool)` decides whether a tool appears in `tools/list`. The agent lists tools
once, at startup, before any user is known. So it drops the deny rules that name a user, removes `user` from
the remaining rules, and runs `decide` with no user. The tool is listed unless the result is `deny`.

## Approvals and the audit log

Every `tools/call` adds one row:

| Column | Value |
|---|---|
| `id` | Increasing integer. |
| `created_at` | Milliseconds since the epoch. |
| `agent`, `user`, `server`, `tool` | The call. `user` is null when the agent acts as itself. |
| `input` | The call's `arguments` as JSON, cut to 4000 characters. |
| `decision` | `allow`, `deny`, `pending`, `approved`, `rejected` or `expired`. |
| `reason` | Why, for `deny` and `pending`. |
| `decided_by` | Who approved or rejected. |
| `trace_id` | The second field of the request's `traceparent` header, so a row links to its trace. |

A call with the effect `approve` is stored as `pending`, and the request waits. The gateway checks the row
every 250 ms. When a person approves, the call goes upstream. When a person rejects, the agent gets a tool
error. After 5 minutes, or when the agent closes the request, the row becomes `expired` and the agent gets
a tool error. Only a `pending` row can change, so two people cannot both settle one call.

The waiting state lives in the database, not in memory. Several gateway replicas can share one database
once a Postgres store exists.

## Code

| File | Contents |
|---|---|
| `src/config.ts` | Reading, checking and editing the config. Tokens and `${VAR}` values. |
| `src/policy.ts` | `decide` and `canList`. Pure functions. |
| `src/store.ts` | The `AuditStore` interface and its SQLite implementation. |
| `src/gateway.ts` | The HTTP routes and the MCP proxy. |
| `src/main.ts` | The `acris-gateway` command. |
| `src/files.ts` | File helpers with no gateway logic. |
| `test/gateway.test.ts` | Tests that use only the HTTP API. |

## Porting

A port is correct when it keeps these unchanged:

- The config format and its defaults, including hashed tokens and `${VAR}` lookup.
- The HTTP API: routes, auth, status codes and JSON shapes.
- The eight steps of [One MCP request](#one-mcp-request), including which headers pass and the `tools/list`
  filter.
- `decide` and `canList`.
- The audit columns and the approval flow, so the CLI and the desktop app work against either version.

`test/gateway.test.ts` writes a config, starts the gateway, and then talks to it only over HTTP. To check
a port, change the two lines in `before()` that create and serve the gateway so they start the port on the
same config file instead. Every test after that stays as it is.

The TypeScript code that edits the config (`addServer`, `issueAgentToken`, `issueAdminToken`) is for setup
tools such as the CLI, not for the running gateway. A port does not need it.

Acris is licensed under Apache-2.0.
