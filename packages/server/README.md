# @acrisai/server

The optional Acris server. A team deploys one, and it keeps the OpenTelemetry traces that every engineer's
agents send. The `acris` CLI and the desktop app read the traces from it. Agents, the CLI, the desktop app
and the MCP gateway all run without it.

```bash
npm install -g @acrisai/server
acris-server                                          # 127.0.0.1:4100, traces in ~/.acris/server.db
ACRIS_SERVER_TOKEN=... acris-server --host 0.0.0.0    # a server the team shares
```

| Flag | Env var | Default |
|---|---|---|
| `--port` | `ACRIS_PORT` | `4100` |
| `--host` | `ACRIS_HOST` | `127.0.0.1` |
| `--database` | `ACRIS_DATABASE` | `~/.acris/server.db` (SQLite) |
| | `ACRIS_SERVER_TOKEN` | none |

With a token, every route except `/api/health` needs `Authorization: Bearer <token>`. The server refuses to
listen on any address other than loopback without a token. The token travels in plain text over HTTP, so
put a shared server behind HTTPS.

| Route | Purpose |
|---|---|
| `POST /v1/traces` | Receives spans as OTLP/HTTP JSON. |
| `GET /api/traces?agent=&limit=` | The newest traces. |
| `GET /api/traces/:id` | Every span of one trace. |
| `GET /api/health` | Liveness check. Needs no token. |

Every response carries the server's version in the `x-acris-version` header.

To point your agents at the server, set its URL in `~/.acris/acris.yaml`, or in a project `acris.yaml` above the agents:

```yaml
server:
  url: https://acris.example.com
```

Each engineer sets the token in `ACRIS_SERVER_TOKEN` or in the desktop app's settings. Agents that the CLI
or the desktop app starts then send their traces here.

Acris is licensed under Apache-2.0.
