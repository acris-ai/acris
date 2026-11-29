#!/usr/bin/env node
// The acris command. Each command parses its arguments, calls AgentService or an HTTP API, and prints the result.
import { Command, InvalidArgumentError, Option } from "commander";
import { existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { isAgentDir, readAgentConfig } from "./agent-config.ts";
import type { AgentService } from "./agents.ts";
import { agentRequest, chatChunks, CliError, serverApi } from "./client.ts";
import { dockerProblem } from "./docker.ts";
import { packageVersion } from "./files.ts";
import { ago, bold, dim, green, ms, red, table, yellow } from "./format.ts";
import { openWorkspace } from "./index.ts";
import { inspectInfra, type Infra } from "./infra.ts";
import { PACKAGE_DIR } from "./paths.ts";
import { spanTree, type Span, type TraceSummary } from "./traces.ts";
import { findWorkspace } from "./workspace.ts";

const VERSION = packageVersion(PACKAGE_DIR);

// Set from the options of the command that runs, before its action starts.
let json = false;
let foundWorkspace: string | undefined;

/** The workspace for commands that work on existing agents. */
function workspace(): string {
  if (!foundWorkspace) {
    throw new CliError("No Acris workspace here. Run this inside a folder with acris.yaml, or create an agent with: acris new <name>");
  }
  // --workspace and ACRIS_WORKSPACE can name a folder that does not exist.
  if (!existsSync(foundWorkspace)) throw new CliError(`The workspace folder ${foundWorkspace} does not exist.`);
  return foundWorkspace;
}

let service: AgentService | undefined;
/** Opened on first use, so commands that need no database never create one. */
const svc = () => (service ??= openWorkspace(workspace()));

/** Prints the result: JSON with --json, otherwise the human text. */
function out(data: unknown, human?: () => string) {
  if (json || !human) console.log(JSON.stringify(data, null, 2));
  else console.log(human());
}

/** Progress text goes to stderr so stdout stays clean for --json. */
const progress = (line: string) => {
  if (!json) process.stderr.write(dim(line) + "\n");
};

/** [agent] argument: a name, a path to an agent folder, or the agent in the current folder. */
function agentArg(value: string | undefined): string {
  if (value && !existsSync(value)) return value;
  const dir = resolve(value ?? ".");
  if (isAgentDir(dir)) return readAgentConfig(dir).name;
  throw new CliError(value ? `"${value}" is not an agent folder.` : "No agent given, and the current folder is not an agent.");
}

function int(value: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new InvalidArgumentError("Use a whole number.");
  return n;
}

const AGENT = "[agent]";

// --- commands ------------------------------------------------------------------

const program = new Command("acris")
  .description("Create, run, version and deploy AI SDK agents.")
  .version(VERSION, "-V, --version", "Print the version")
  .helpOption("-h, --help", "Print help")
  // Program options come before the command, so `start --version <v>` belongs to start.
  .enablePositionalOptions()
  .showHelpAfterError("Run acris --help for every command.")
  .addHelpText(
    "after",
    `
A workspace is a folder of agents, one agent per subfolder, with an acris.yaml at its root.
Commands run in the workspace that holds the current folder. \`new\` makes the current folder
a workspace when it is not inside one. [agent] defaults to the agent in the current folder.
Only traces and trace need the Acris server.`,
  );

program.commandsGroup("Overview:").helpCommand("help [command]", "Print help for a command");

program
  .command("status")
  .description("Show Docker, the agents and the server")
  .action(async () => {
    const infra = await inspectInfra(svc());
    out(infra, () =>
      [
        `${bold("Workspace")}  ${infra.workspace}`,
        ...infra.environments.map(
          (e) => `${bold("Docker")}     ${e.available ? green("running") : red("not running")} ${dim(`(environment ${e.name})`)}`,
        ),
        `${bold("Server")}     ${serverLine(infra.server)}`,
        "",
        infra.agents.length
          ? table(
              ["AGENT", "STATUS", "RUNNING", "PORT", "MISSING ENV"],
              infra.agents.map((a) => [
                a.name,
                colorStatus(a.status),
                a.runningVersion ?? "-",
                String(a.port),
                a.missingEnv.join(", ") || "-",
              ]),
            )
          : "No agents yet. Create one with: acris new <name>",
      ].join("\n"),
    );
  });

program.commandsGroup("Agents:");

program
  .command("new")
  .description("Create an agent from the template")
  .argument("<name>")
  .option("--description <text>", "What the agent does")
  .addOption(new Option("--provider <provider>", "The model provider").choices(["anthropic", "openai"]))
  .option("--model <id>", "The model id")
  .action(async (name: string, opts: { description?: string; provider?: "anthropic" | "openai"; model?: string }) => {
    // Like `cargo new`, a new agent goes in the current folder unless that folder is inside a workspace.
    // A --workspace folder that does not exist yet is created.
    const dir = foundWorkspace ?? process.cwd();
    mkdirSync(dir, { recursive: true });
    service = openWorkspace(dir);
    const agent = await service.create({ name, description: opts.description, provider: opts.provider, model: opts.model }, progress);
    out(agent, () =>
      [
        `Created ${bold(agent.name)} in ${agent.dir}`,
        agent.missingEnv.length ? `Add ${agent.missingEnv.join(", ")} to ${join(agent.dir, ".env")}` : "",
        `Next: cd ${agent.dir} && acris dev --watch`,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  });

program
  .command("ls")
  .description("List agents with status, running version and port")
  .action(async () => {
    const agents = await svc().list();
    const problem = await dockerProblem();
    out(agents, () =>
      agents.length
        ? (problem ? `${problem}\n\n` : "") +
          table(
            ["AGENT", "STATUS", "RUNNING", "LATEST", "PORT", "MODEL"],
            agents.map((a) => [
              a.name,
              colorStatus(a.status),
              a.runningVersion ?? "-",
              a.version,
              String(a.port),
              a.manifest ? `${a.manifest.model.provider}/${a.manifest.model.id}` : "-",
            ]),
          )
        : `No agents in ${svc().workspace}. Create one with: acris new <name>`,
    );
  });

program
  .command("dev")
  .description("Run the code in the foreground; Ctrl+C stops it")
  .argument(AGENT)
  .option("--watch", "Reload on every save")
  .action(async (agent: string | undefined, opts: { watch?: boolean }) => {
    const name = agentArg(agent);
    const { url } = await svc().dev(name, { watch: opts.watch }, progress);
    process.stderr.write(`${bold(name)} is running at ${url}${opts.watch ? " (reloads on save)" : ""}. Ctrl+C stops it.\n`);

    let stopping = false;
    const stop = async () => {
      if (stopping) return;
      stopping = true;
      process.stderr.write("\nStopping…\n");
      await svc()
        .stop(name)
        .catch(() => {});
      process.exit(0);
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);

    for await (const chunk of await svc().logs(name, { follow: true, tail: 50 })) process.stdout.write(chunk);
    if (!stopping) process.stderr.write("The container exited.\n");
  });

program
  .command("start")
  .description("Build the code if it changed and run it in the background. Starting a running agent restarts it")
  .argument(AGENT)
  .option("--version <v>", "Run this built version without building")
  .action(async (agent: string | undefined, opts: { version?: string }) => {
    const name = agentArg(agent);
    const result = await svc().start(name, { version: opts.version }, progress);
    out(result, () => `${bold(`${name}@${result.version}`)} is running at http://127.0.0.1:${result.port}`);
  });

program
  .command("stop")
  .description("Stop the agent")
  .argument(AGENT)
  .action(async (agent: string | undefined) => {
    const name = agentArg(agent);
    await svc().stop(name);
    out({ ok: true }, () => `Stopped ${name}.`);
  });

program
  .command("build")
  .description("Build an immutable version")
  .argument(AGENT)
  .addOption(new Option("--bump <part>", "Raise this part of the version first").choices(["patch", "minor", "major"]))
  .action(async (agent: string | undefined, opts: { bump?: "patch" | "minor" | "major" }) => {
    const name = agentArg(agent);
    const result = await svc().build(name, { bump: opts.bump }, progress);
    out(result, () => (result.reused ? `${name}@${result.version} is already built.` : `Built ${bold(`${name}@${result.version}`)}`));
  });

program
  .command("logs")
  .description("Print the agent's logs")
  .argument(AGENT)
  .option("-f, --follow", "Keep printing new lines")
  .option("--tail <n>", "Start with the last n lines", int, 200)
  .action(async (agent: string | undefined, opts: { follow?: boolean; tail: number }) => {
    const stream = await svc().logs(agentArg(agent), { follow: opts.follow ?? false, tail: opts.tail });
    for await (const chunk of stream) process.stdout.write(chunk);
  });

program
  .command("versions")
  .description("Show the version history and deployments")
  .argument(AGENT)
  .action(async (agent: string | undefined) => {
    const name = agentArg(agent);
    const h = await svc().history(name);
    out(h, () =>
      [
        bold("Versions"),
        h.versions.length
          ? table(
              ["", "VERSION", "GIT", "BUILT"],
              h.versions.map((v) => [v.version === h.current ? green("●") : " ", v.version, v.git_sha ?? "-", ago(v.created_at)]),
            )
          : "  none yet — run acris build",
        "",
        bold("Deployments (local)"),
        h.deployments.length
          ? table(
              ["ACTION", "VERSION", "BY", "WHEN"],
              h.deployments.slice(0, 10).map((d) => [d.action, d.version ?? "-", d.actor, ago(d.created_at)]),
            )
          : "  none yet",
      ].join("\n"),
    );
  });

program
  .command("rollback")
  .description("Run the previous version, or the one --to names")
  .argument(AGENT)
  .option("--to <v>", "The version to run")
  .action(async (agent: string | undefined, opts: { to?: string }) => {
    const name = agentArg(agent);
    const result = await svc().rollback(name, { to: opts.to });
    out(result, () => `Rolled ${name} back to ${bold(result.version)}.`);
  });

program.commandsGroup("Calling agents:");

program
  .command("chat")
  .description("Send one message and print the reply")
  .argument("<agent>")
  .argument("<message...>")
  .action(async (name: string, words: string[]) => {
    const message = { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text: words.join(" ") }] };
    const res = await agentRequest(svc(), name, "POST", "/v1/chat", { messages: [message] });

    let text = "";
    let traceId: string | undefined;
    const toolCalls = new Map<string, { tool: string; input: unknown; output?: unknown; error?: string }>();
    for await (const chunk of chatChunks(res)) {
      switch (chunk.type) {
        case "start":
          traceId = (chunk.messageMetadata as { traceId?: string } | undefined)?.traceId;
          break;
        case "text-delta":
          text += chunk.delta;
          if (!json) process.stdout.write(chunk.delta);
          break;
        case "tool-input-available":
          toolCalls.set(chunk.toolCallId, { tool: chunk.toolName, input: chunk.input });
          progress(`→ ${chunk.toolName} ${JSON.stringify(chunk.input)}`);
          break;
        case "tool-output-available": {
          const call = toolCalls.get(chunk.toolCallId);
          if (call) call.output = chunk.output;
          progress(`← ${JSON.stringify(chunk.output)}`);
          break;
        }
        // A call with invalid input fails without a tool-input-available chunk first.
        case "tool-output-error": {
          const call = toolCalls.get(chunk.toolCallId);
          if (call) call.error = chunk.errorText;
          progress(`← error: ${chunk.errorText}`);
          break;
        }
        case "error":
          throw new CliError(chunk.errorText);
      }
    }
    if (json) out({ text, toolCalls: [...toolCalls.values()], traceId });
    else process.stdout.write(`\n${traceId ? dim(`trace ${traceId}`) + "\n" : ""}`);
  });

program
  .command("tools")
  .description("List the tools with their input schemas")
  .argument(AGENT)
  .action(async (agent: string | undefined) => {
    const res = await agentRequest(svc(), agentArg(agent), "GET", "/v1/tools");
    const { tools } = (await res.json()) as { tools: { name: string; description: string; inputSchema: { properties?: unknown } }[] };
    out(tools, () =>
      tools.map((t) => `${bold(t.name)}  ${t.description}\n  input: ${JSON.stringify(t.inputSchema.properties ?? {})}`).join("\n"),
    );
  });

program
  .command("tool")
  .description("Call one tool directly")
  .argument("<agent>")
  .argument("<tool>")
  .option("--input <json>", "The tool's input", "{}")
  .action(async (name: string, tool: string, opts: { input: string }) => {
    let input: unknown;
    try {
      input = JSON.parse(opts.input);
    } catch {
      throw new CliError("--input must be valid JSON.");
    }
    const res = await agentRequest(svc(), name, "POST", `/v1/tools/${encodeURIComponent(tool)}`, input);
    // An agent without a trace server has no trace id.
    const result = (await res.json()) as { output: unknown; traceId?: string };
    out(result, () => JSON.stringify(result.output, null, 2) + (result.traceId ? `\n${dim(`trace ${result.traceId}`)}` : ""));
  });

program.commandsGroup("Traces (need the team's Acris server: set server.url in acris.yaml):");

program
  .command("traces")
  .description("List the newest traces")
  .option("--agent <name>", "Only this agent's traces")
  .option("--limit <n>", "How many traces", int, 20)
  .action(async (opts: { agent?: string; limit: number }) => {
    const q = new URLSearchParams({ limit: String(opts.limit), ...(opts.agent ? { agent: opts.agent } : {}) });
    const { traces } = await serverApi<{ traces: TraceSummary[] }>(workspace(), `/api/traces?${q}`);
    out(traces, () =>
      traces.length
        ? table(
            ["TRACE", "AGENT", "VERSION", "WHEN", "DURATION", "TOKENS", "INPUT"],
            traces.map((t) => [
              t.error ? red(t.trace_id.slice(0, 12)) : t.trace_id.slice(0, 12),
              t.agent ?? "-",
              t.version ?? "-",
              ago(t.start_ns / 1e6),
              ms((t.end_ns - t.start_ns) / 1e6),
              t.input_tokens + t.output_tokens ? `${t.input_tokens}→${t.output_tokens}` : "-",
              (t.input ?? t.name).replace(/\s+/g, " ").slice(0, 40),
            ]),
          )
        : "No traces yet.",
    );
  });

program
  .command("trace")
  .description("Print one trace as a span tree")
  .argument("<id>", "A trace id, or the 12-character prefix that traces prints")
  .action(async (id: string) => {
    let traceId = id;
    if (id.length < 32) {
      const { traces } = await serverApi<{ traces: { trace_id: string }[] }>(workspace(), "/api/traces?limit=500");
      traceId = traces.find((t) => t.trace_id.startsWith(id))?.trace_id ?? id;
    }
    const trace = await serverApi<{ traceId: string; spans: Span[] }>(workspace(), `/api/traces/${traceId}`);
    out(trace, () => spanTree(trace.spans));
  });

// Every command takes --json and --workspace. They go on each command that runs, so they can follow its arguments.
for (const command of everyCommand(program).filter((c) => c.commands.length === 0)) {
  command
    .option("--json", "Print JSON")
    .option("--workspace <dir>", "Use this workspace instead of the one that holds the current folder")
    .hook("preAction", (_, action) => {
      const opts = action.opts<{ json?: boolean; workspace?: string }>();
      json = opts.json ?? false;
      foundWorkspace = findWorkspace(opts.workspace);
    });
}

function everyCommand(parent: Command): Command[] {
  return parent.commands.flatMap((c) => [c, ...everyCommand(c)]);
}

// --- output ------------------------------------------------------------------

function colorStatus(status: string): string {
  if (status === "running") return green(status);
  if (status === "error" || status === "unhealthy") return red(status);
  if (status === "building" || status === "starting") return yellow(status);
  return dim(status);
}

function serverLine(server: Infra["server"]): string {
  if (!server.configured) return `${dim("not set up")}  ${dim("Agents send no traces. Set server.url in acris.yaml to keep them.")}`;
  if (server.error) return `${red(server.running ? "error" : "not reachable")}  ${dim(server.url ?? "")}  ${server.error}`;
  return `${green("connected")}  ${dim(server.url ?? "")}`;
}

// --- main ----------------------------------------------------------------------

try {
  await program.parseAsync();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (json) console.log(JSON.stringify({ error: message }));
  else console.error(red("error: ") + message);
  process.exitCode = 1;
} finally {
  await service?.store.close();
}
