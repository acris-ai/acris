#!/usr/bin/env node
// The acris-gateway command: it starts the gateway, prints new tokens and runs the demo MCP server.
import { Command, InvalidArgumentError } from "commander";
import { existsSync } from "node:fs";
import { CONFIG_FILE, hashToken, newToken } from "./config.ts";
import { DEMO_API_KEY, startDemoMcp } from "./demo-mcp.ts";
import { GATEWAY_VERSION as VERSION, startGateway } from "./index.ts";

function port(value: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new InvalidArgumentError("Use a port number from 1 to 65535.");
  return n;
}

function listenError(error: NodeJS.ErrnoException, port: number): string {
  return error.code === "EADDRINUSE" ? `Port ${port} is in use. Stop the other program, or pass another --port.` : error.message;
}

const program = new Command("acris-gateway")
  .description("The Acris MCP gateway")
  .version(VERSION)
  // Program options come before a command, so `demo-mcp --port` belongs to demo-mcp.
  .enablePositionalOptions()
  .argument("[config]", "the gateway config", CONFIG_FILE)
  .option("--port <n>", "the port to listen on, instead of the one in the config", port)
  .action((configPath: string, opts: { port?: number }) => {
    if (!existsSync(configPath)) program.error(`${configPath} not found. Pass the path to a gateway config.`);
    const { server, host, port } = startGateway({ configPath, port: opts.port });
    server.once("error", (error) => program.error(listenError(error, port)));
    server.once("listening", () => console.log(`[acris] gateway on http://${host}:${port}, config ${configPath}`));
  });

program
  .command("token")
  .description("Print a new token and the SHA-256 hash to put in the config")
  .action(() => {
    const token = newToken();
    console.log(`token:        ${token}\ntoken_sha256: ${hashToken(token)}`);
  });

program
  .command("demo-mcp")
  .description("Run a demo MCP server with fake support tickets, for trying the gateway")
  .option("--port <n>", "the port", port, 4300)
  .action((opts: { port: number }) => {
    startDemoMcp(opts.port);
    console.log(`[acris] demo MCP server on http://127.0.0.1:${opts.port}/mcp. Its API key is "${DEMO_API_KEY}".`);
  });

program.parse();
