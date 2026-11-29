#!/usr/bin/env node
// The acris-server command. It reads the options and the token from the environment, then starts the server.
import { Command, InvalidArgumentError, Option } from "commander";
import { DEFAULT_DATABASE, DEFAULT_PORT, SERVER_VERSION as VERSION, startServer } from "./index.ts";

function port(value: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new InvalidArgumentError("Use a port number from 1 to 65535.");
  return n;
}

const program = new Command("acris-server")
  .description("The Acris server. It keeps the traces that agents send.")
  .version(VERSION)
  .addOption(new Option("--port <n>", "the port to listen on").env("ACRIS_PORT").argParser(port).default(DEFAULT_PORT))
  .addOption(new Option("--host <host>", "the address to listen on").env("ACRIS_HOST").default("127.0.0.1"))
  .addOption(new Option("--database <path>", "the SQLite file").env("ACRIS_DATABASE").default(DEFAULT_DATABASE.path, "~/.acris/server.db"))
  // The token is read only from the environment, so it never shows in the process list.
  .addHelpText("after", "\nSet ACRIS_SERVER_TOKEN to require a token. A host other than 127.0.0.1 or localhost requires one.")
  .action((opts: { port: number; host: string; database: string }) => {
    try {
      const { server, port, host } = startServer({
        port: opts.port,
        host: opts.host,
        database: { driver: "sqlite", path: opts.database },
        token: process.env.ACRIS_SERVER_TOKEN || undefined,
      });
      server.once("error", (error: NodeJS.ErrnoException) =>
        program.error(
          error.code === "EADDRINUSE" ? `Port ${port} is in use. Stop the other program, or pass another --port.` : error.message,
        ),
      );
      server.once("listening", () => console.log(`[acris] server on http://${host}:${port}`));
    } catch (error) {
      program.error((error as Error).message);
    }
  });

program.parse();
