// The library entry of @acrisai/gateway. The acris-gateway command and the tests start the gateway through it.
import { serve } from "@hono/node-server";
import { resolve } from "node:path";
import { readConfig } from "./config.ts";
import { createGateway, type GatewayOptions } from "./gateway.ts";

export { createGateway, GATEWAY_VERSION, type Gateway, type GatewayOptions } from "./gateway.ts";
export * from "./config.ts";
export { canList, decide, type ToolCall } from "./policy.ts";
export { SqliteAuditStore, type AuditDecision, type AuditRow, type AuditStore } from "./store.ts";

/** Starts the gateway on the host and port from its config. `port` overrides the config. */
export function startGateway(opts: GatewayOptions & { port?: number }) {
  const config = readConfig(resolve(opts.configPath));
  const port = opts.port ?? config.port;
  const gateway = createGateway(opts);
  const server = serve({ fetch: gateway.fetch, port, hostname: config.host });
  return {
    server,
    port,
    host: config.host,
    fetch: gateway.fetch,
    close: async () => {
      server.close();
      await gateway.close();
    },
  };
}
