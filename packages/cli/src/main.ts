#!/usr/bin/env node
// The acris command. Each command parses its arguments, calls AgentService or an HTTP API, and prints the result.
// Commands are grouped by what they act on: `acris agent ...` and `acris trace ...`. More groups, such as
// `mcp` and `gateway`, follow the same shape. Every error says what to type next, for people and for agents.
import { Command, CommanderError, Help, InvalidArgumentError, Option } from "commander";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { isAgentDir, readAgentConfig } from "./agent-config.ts";
import type { AgentService } from "./agents.ts";
import { agentRequest, chatChunks, CliError, serverApi, type Hint } from "./client.ts";
import { dockerProblem } from "./docker.ts";
import { packageVersion } from "./files.ts";
import { ago, bold, cyan, dim, green, hasColors, marked, ms, red, table, yellow } from "./format.ts";
import { openHome } from "./index.ts";
import { inspectInfra, type Infra } from "./infra.ts";
import { PACKAGE_DIR } from "./paths.ts";
import { spanTree, type Span, type TraceSummary } from "./traces.ts";

const VERSION = packageVersion(PACKAGE_DIR);

// Set from the options of the command that runs, before its action starts.
let json = false;
let current: Command | undefined;
// Parse errors happen before the options are read, so --json is also looked for here.
const wantsJson = process.argv.includes("--json");

let service: AgentService | undefined;
/** Opened on first use, so commands that need no database never create one. */
const svc = () => (service ??= openHome());

/** Prints the result: JSON with --json, otherwise the human text. */
function out(data: unknown, human?: () => string) {
  if (json || !human) console.log(JSON.stringify(data, null, 2));
  else console.log(marked(human()));
}

/** Progress text goes to stderr so stdout stays clean for --json. */
const progress = (line: string) => {
  if (!json) process.stderr.write(dim(line) + "\n");
};

/** [agent] argument: a name, a path to an agent folder, or the agent in the current folder. A folder is added on first use. */
async function agentArg(value: string | undefined): Promise<string> {
  const dir = await agentDir(value);
  if (!dir) {
    const agents = await svc().names();
    if (!agents.includes(value!)) throw new CliError(`There is no agent named "${value}".`, { ...hintFor(current!), agents });
    return value!;
  }
  await svc().add(dir);
  return readAgentConfig(dir).name;
}

/**
 * The agent folder that [agent] names, or undefined when it is a name. A value written as a path, such as
 * ./jira, must be an agent folder.
 */
async function agentDir(value: string | undefined): Promise<string | undefined> {
  const dir = resolve(value ?? ".");
  if (isAgentDir(dir)) return dir;
  if (value && !/^[.~/]|[/\\]/.test(value)) return undefined;
  const hint = { ...hintFor(current!), agents: await svc().names() };
  if (value) throw new CliError(`"${value}" is not an agent folder.`, hint);
  throw new CliError("The agent's name is missing.", hint);
}

/** The path with the home folder written as ~, as people type it. */
const tilde = (path: string) => (path.startsWith(homedir()) ? "~" + path.slice(homedir().length) : path);

function int(value: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new InvalidArgumentError("Use a whole number.");
  return n;
}

/** The examples of each command. Its help prints them, and so does an error about its arguments. */
const EXAMPLES = new Map<Command, string[]>();
/** Text that a command's help prints last, after the options. */
const NOTES = new Map<Command, string>();

function examples(cmd: Command, ...lines: string[]): Command {
  EXAMPLES.set(cmd, lines);
  return cmd;
}

/**
 * Commander's help, with the sections in the order people use them: what to type, the examples, then the
 * options. A blank line opens and closes it, so it stands apart from the prompt.
 */
function helpText(cmd: Command, helper: Help): string {
  const width = helper.padWidth(cmd, helper);
  const item = (term: string, description: string) => helper.formatItem(term, width, description, helper);
  const section = (title: string, lines: string[]) => (lines.length ? [helper.styleTitle(title), ...lines, ""] : []);
  const description = helper.commandDescription(cmd);
  const note = NOTES.get(cmd);
  return [
    "",
    `${helper.styleTitle("Usage:")} ${helper.styleUsage(helper.commandUsage(cmd))}`,
    "",
    ...(description ? [helper.boxWrap(helper.styleCommandDescription(description), helper.helpWidth ?? 80), ""] : []),
    ...section(
      "Commands:",
      helper
        .visibleCommands(cmd)
        .map((c) =>
          item(helper.styleSubcommandTerm(helper.subcommandTerm(c)), helper.styleSubcommandDescription(helper.subcommandDescription(c))),
        ),
    ),
    ...section(
      "Arguments:",
      helper
        .visibleArguments(cmd)
        .map((a) => item(helper.styleArgumentTerm(helper.argumentTerm(a)), helper.styleArgumentDescription(helper.argumentDescription(a)))),
    ),
    ...section("Examples:", (EXAMPLES.get(cmd) ?? []).map(example)),
    ...section(
      "Options:",
      helper
        .visibleOptions(cmd)
        .map((o) => item(helper.styleOptionTerm(helper.optionTerm(o)), helper.styleOptionDescription(helper.optionDescription(o)))),
    ),
    ...(note ? [marked(note, helpColors), ""] : []),
    "",
  ].join("\n");
}

/** An example line: the command in cyan, and its comment dim so the command stands out. */
function example(line: string): string {
  const at = line.indexOf("  # ");
  const [command, comment] = at < 0 ? [line, ""] : [line.slice(0, at), line.slice(at)];
  return "  " + cyan(command, helpColors) + dim(marked(comment, helpColors), helpColors);
}

// Commander says whether the help goes to a color terminal. Dim and cyan are standard colors, so light and
// dark themes both adjust them.
let helpColors = false;
const typed = (text: string) => cyan(text, helpColors);

const AGENT_ARG = "The agent's name, as `acris agent ls` shows it. You can leave it out inside the agent's folder";
const NO_AGENTS = "No agents yet. Create one with `acris agent create <name>`.";

/**
 * How a command appears in its group's list: its arguments and required options, such as
 * `chat [agent] -m <text>`. Every command takes --json, so "[options]" would only add noise.
 */
const commandTerm = (cmd: Command) => [cmd.name(), ...operands(cmd)].join(" ");

/** The arguments and required options of a command, in the order people type them. */
function operands(cmd: Command): string[] {
  const args = cmd.registeredArguments.map((a) => (a.required ? `<${a.name()}>` : `[${a.name()}]`));
  const required = cmd.options.filter((o) => o.mandatory).map((o) => `${o.short ?? o.long} ${o.flags.match(/<[^>]+>/)?.[0] ?? ""}`.trim());
  return [...args, ...required];
}

// --- commands ------------------------------------------------------------------

const program = new Command("acris")
  .description("Create, run and call AI SDK agents")
  .usage("<command> [options]")
  .version(VERSION, "-V, --version", "Print the version")
  .helpOption("-h, --help", "Print help")
  .helpCommand("help [command]", "Print help for a command")
  // Program options come before the command, so `start --version <v>` belongs to start.
  .enablePositionalOptions()
  // Subcommands copy these settings, so they must come before the first one.
  .exitOverride()
  .configureHelp({
    subcommandTerm: commandTerm,
    prepareContext(context) {
      Help.prototype.prepareContext.call(this, context);
      helpColors = context.outputHasColors ?? false;
    },
    styleTitle: (title) => dim(title, helpColors),
    styleCommandText: typed,
    styleSubcommandText: typed,
    styleOptionText: typed,
    styleArgumentText: typed,
    styleDescriptionText: (text) => marked(text, helpColors),
    formatHelp: helpText,
  });

examples(
  program,
  "acris agent create jira                               # create an agent in a new folder ./jira",
  "acris agent watch jira                                # run it, and reload it each time you save a file",
  'acris agent chat jira --message "What can you do?"    # send it a message and print the reply',
  "acris status                                          # show Docker, every agent and the team server",
);
NOTES.set(
  program,
  `Type \`acris agent\` to see the agent commands. Add \`--help\` to any command to see its arguments,
options and examples. Every command works from any folder and takes \`--json\`.`,
);

program
  .command("status")
  .description("Show Docker, the status of every agent, and the team server")
  .action(async () => {
    const infra = await inspectInfra(svc(), process.cwd());
    out(infra, () =>
      [
        `${bold("Home")}       ${tilde(infra.home)}`,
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
          : NO_AGENTS,
      ].join("\n"),
    );
  });

// --- acris agent ---------------------------------------------------------------

const agent = program.command("agent").helpCommand(false).description("Create, run and call agents").usage("<command> [options]");
NOTES.set(
  agent,
  `Acris keeps a list of your agents in ~/.acris. The desktop app shows the same list. \`create\` and \`add\`
put an agent on it, and so does running any command inside an agent's folder. \`remove\` takes one off.

\`[agent]\` is the agent's name, as \`acris agent ls\` shows it. Every command finds the agent by that name,
from any folder. Inside the agent's folder you can leave the name out.`,
);
examples(
  agent,
  "acris agent create jira           # create the agent jira in a new folder ./jira",
  "acris agent ls                    # list your agents",
  "acris agent watch jira            # run jira, and reload it each time you save a file",
  "cd jira && acris agent watch      # the same, from inside the agent's folder",
);

examples(
  agent
    .command("create")
    .description("Create a new agent in a new folder inside the current folder, and add it to your agent list")
    .argument("<name>", "Lowercase letters, digits and dashes. The new folder gets the same name")
    .option("--description <text>", "What the agent does. It goes in package.json")
    .addOption(new Option("--provider <provider>", "The model provider. Defaults to anthropic").choices(["anthropic", "openai"]))
    .option("--model <id>", "The model id. Defaults to claude-sonnet-5-5 for anthropic and gpt-5 for openai")
    .action(async (name: string, opts: { description?: string; provider?: "anthropic" | "openai"; model?: string }) => {
      const input = { name, description: opts.description, provider: opts.provider, model: opts.model, parent: process.cwd() };
      const created = await svc().create(input, progress);
      out(created, () =>
        [
          `Created ${bold(created.name)} in ${tilde(created.dir)}`,
          created.missingEnv.length ? `Add ${created.missingEnv.join(", ")} to ${tilde(join(created.dir, ".env"))}` : "",
          `Next, run \`acris agent watch ${created.name}\`.`,
        ]
          .filter(Boolean)
          .join("\n"),
      );
    }),
  "acris agent create jira       # creates ./jira with an Anthropic model",
  'acris agent create jira --provider openai --model gpt-5 --description "Triages Jira issues"',
);

examples(
  agent
    .command("add")
    .description("Add an existing agent folder to your agent list, so commands and the desktop app find it")
    .argument("[folder]", "An agent's folder, or a folder with agents in its subfolders. Defaults to the current folder")
    .action(async (folder: string | undefined) => {
      const added = await svc().add(folder ?? ".");
      out(added, () =>
        added.length ? added.map((a) => `Added ${bold(a.name)} from ${tilde(a.dir)}`).join("\n") : "Every agent there is already added.",
      );
    }),
  "acris agent add ~/dev/jira    # adds the agent in that folder",
  "acris agent add               # adds the agent here, or every agent in this folder's subfolders",
);

examples(
  agent
    .command("ls")
    .description("List your agents with their status, version, port and folder")
    .action(async () => {
      const agents = await svc().list();
      const problem = await dockerProblem();
      out(agents, () =>
        agents.length
          ? (problem ? `${problem}\n\n` : "") +
            table(
              ["AGENT", "STATUS", "RUNNING", "LATEST", "PORT", "MODEL", "FOLDER"],
              agents.map((a) => [
                a.name,
                colorStatus(a.status),
                a.runningVersion ?? "-",
                a.version,
                String(a.port),
                a.manifest ? `${a.manifest.model.provider}/${a.manifest.model.id}` : "-",
                tilde(a.dir),
              ]),
            )
          : NO_AGENTS,
      );
    }),
  "acris agent ls",
  "acris agent ls --json         # every field, as JSON",
);

examples(
  agent
    .command("watch")
    .description("Run the agent from its source code, and reload it each time you save a file")
    .argument("[agent]", AGENT_ARG)
    .option("-d, --detach", "Return once the agent runs, and keep it running in the background. `--json` does the same")
    .action(async (value: string | undefined, opts: { detach?: boolean }) => {
      const name = await agentArg(value);
      const { url } = await svc().watch(name, progress);
      if (opts.detach || json) {
        out(
          { name, url },
          () => `${bold(name)} is running at ${url} and reloads on every save.\nStop it with \`acris agent stop ${name}\`.`,
        );
        return;
      }
      process.stderr.write(`${bold(name)} is running at ${url} and reloads on every save. Ctrl+C stops it.\n`);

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
    }),
  "acris agent watch jira            # runs in this terminal and prints its logs; Ctrl+C stops it",
  "acris agent watch jira --detach   # runs in the background; `acris agent stop jira` stops it",
);

examples(
  agent
    .command("start")
    .description("Build a new version if the code changed, then run it in the background")
    .argument("[agent]", AGENT_ARG)
    .option("--version <v>", "Run this version, which is already built, instead. `acris agent versions` lists them")
    .action(async (value: string | undefined, opts: { version?: string }) => {
      const name = await agentArg(value);
      const result = await svc().start(name, { version: opts.version }, progress);
      out(result, () => `${bold(`${name}@${result.version}`)} is running at http://127.0.0.1:${result.port}`);
    }),
  "acris agent start jira                             # builds if needed, then runs; run it again to restart",
  "acris agent start jira --version 0.1.2-3f9a2c1d    # runs an earlier version without building",
);

examples(
  agent
    .command("stop")
    .description("Stop the agent, whether `watch` or `start` started it")
    .argument("[agent]", AGENT_ARG)
    .action(async (value: string | undefined) => {
      const name = await agentArg(value);
      await svc().stop(name);
      out({ ok: true }, () => `Stopped ${name}.`);
    }),
  "acris agent stop jira",
);

examples(
  agent
    .command("logs")
    .description("Print the agent's output")
    .argument("[agent]", AGENT_ARG)
    .option("-f, --follow", "Keep printing new lines until you press Ctrl+C")
    .option("--tail <n>", "Print only the last n lines first", int, 200)
    .action(async (value: string | undefined, opts: { follow?: boolean; tail: number }) => {
      const stream = await svc().logs(await agentArg(value), { follow: opts.follow ?? false, tail: opts.tail });
      for await (const chunk of stream) process.stdout.write(chunk);
    }),
  "acris agent logs jira                       # the last 200 lines",
  "acris agent logs jira --follow --tail 50    # the last 50 lines, then each new line",
);

examples(
  agent
    .command("chat")
    .description("Send the running agent one message and print its reply")
    .argument("[agent]", AGENT_ARG)
    .requiredOption("-m, --message <text>", "The message to send")
    .action(async (value: string | undefined, opts: { message: string }) => {
      const message = { id: crypto.randomUUID(), role: "user", parts: [{ type: "text", text: opts.message }] };
      const res = await agentRequest(svc(), await agentArg(value), "POST", "/v1/chat", { messages: [message] });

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
    }),
  'acris agent chat jira --message "Which issues are open?"',
);

examples(
  agent
    .command("tools")
    .description("List the running agent's tools and the input each one takes")
    .argument("[agent]", AGENT_ARG)
    .action(async (value: string | undefined) => {
      const res = await agentRequest(svc(), await agentArg(value), "GET", "/v1/tools");
      const { tools } = (await res.json()) as { tools: { name: string; description: string; inputSchema: { properties?: unknown } }[] };
      out(tools, () =>
        tools.map((t) => `${bold(t.name)}  ${t.description}\n  input: ${JSON.stringify(t.inputSchema.properties ?? {})}`).join("\n"),
      );
    }),
  "acris agent tools jira",
);

examples(
  agent
    .command("call")
    .description("Call one tool of the running agent directly, without the model")
    .argument("[agent]", AGENT_ARG)
    .requiredOption("-t, --tool <name>", "The tool to call. `acris agent tools` lists them")
    .option("-i, --input <json>", "The tool's input as a JSON object", "{}")
    .action(async (value: string | undefined, opts: { tool: string; input: string }) => {
      let input: unknown;
      try {
        input = JSON.parse(opts.input);
      } catch {
        throw new CliError("`--input` must be valid JSON.", hintFor(current!));
      }
      const res = await agentRequest(svc(), await agentArg(value), "POST", `/v1/tools/${encodeURIComponent(opts.tool)}`, input);
      // An agent without a trace server has no trace id.
      const result = (await res.json()) as { output: unknown; traceId?: string };
      out(result, () => JSON.stringify(result.output, null, 2) + (result.traceId ? `\n${dim(`trace ${result.traceId}`)}` : ""));
    }),
  `acris agent call jira --tool add --input '{"a": 2, "b": 3}'    # prints 5`,
);

examples(
  agent
    .command("build")
    .description("Build a new version of the agent without running it")
    .argument("[agent]", AGENT_ARG)
    .addOption(
      new Option("--bump <part>", "Raise this part of the version in package.json before building").choices(["patch", "minor", "major"]),
    )
    .action(async (value: string | undefined, opts: { bump?: "patch" | "minor" | "major" }) => {
      const name = await agentArg(value);
      const result = await svc().build(name, { bump: opts.bump }, progress);
      out(result, () => (result.reused ? `${name}@${result.version} is already built.` : `Built ${bold(`${name}@${result.version}`)}`));
    }),
  "acris agent build jira                  # builds the version that package.json names",
  "acris agent build jira --bump minor     # 0.1.3 becomes 0.2.0, then it builds",
);

examples(
  agent
    .command("versions")
    .description("List the agent's built versions, and when each one started and stopped")
    .argument("[agent]", AGENT_ARG)
    .action(async (value: string | undefined) => {
      const name = await agentArg(value);
      const h = await svc().history(name);
      out(h, () =>
        [
          bold("Versions"),
          h.versions.length
            ? table(
                ["", "VERSION", "GIT", "BUILT"],
                h.versions.map((v) => [v.version === h.current ? green("●") : " ", v.version, v.git_sha ?? "-", ago(v.created_at)]),
              )
            : `  none yet. Build one with \`acris agent build ${name}\`.`,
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
    }),
  "acris agent versions jira",
);

examples(
  agent
    .command("rollback")
    .description("Run the version that ran before the current one, or the one that `--to` names")
    .argument("[agent]", AGENT_ARG)
    .option("--to <v>", "The version to run. `acris agent versions` lists them")
    .action(async (value: string | undefined, opts: { to?: string }) => {
      const name = await agentArg(value);
      const result = await svc().rollback(name, { to: opts.to });
      out(result, () => `Rolled ${name} back to ${bold(result.version)}.`);
    }),
  "acris agent rollback jira                       # runs the previous version",
  "acris agent rollback jira --to 0.1.0-9c1e7b2a   # runs that version",
);

examples(
  agent
    .command("remove")
    .description("Remove the agent from your agent list and stop it. Its folder is not deleted")
    .argument("[agent]", AGENT_ARG)
    .action(async (value: string | undefined) => {
      const dir = await agentDir(value);
      const name = dir ? readAgentConfig(dir).name : value!;
      await svc().remove(name);
      out({ ok: true }, () => `Removed ${name}. Its folder is unchanged. Run \`acris agent add <folder>\` to bring it back.`);
    }),
  "acris agent remove jira       # `acris agent add <folder>` puts it back",
);

// --- acris trace ---------------------------------------------------------------

const trace = program
  .command("trace")
  .helpCommand(false)
  .description("Read the agents' traces from the team's Acris server")
  .usage("<command> [options]");
NOTES.set(trace, "Traces need the team's Acris server. Set `server.url` in ~/.acris/acris.yaml, or `ACRIS_SERVER_URL`.");
examples(trace, "acris trace ls                    # list the newest traces", "acris trace show 3f9a2c1d7b4e     # print one trace");

examples(
  trace
    .command("ls")
    .description("List traces, newest first")
    .option("--agent <name>", "List only this agent's traces")
    .option("--limit <n>", "How many traces to list", int, 20)
    .action(async (opts: { agent?: string; limit: number }) => {
      const q = new URLSearchParams({ limit: String(opts.limit), ...(opts.agent ? { agent: opts.agent } : {}) });
      const { traces } = await serverApi<{ traces: TraceSummary[] }>(process.cwd(), `/api/traces?${q}`);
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
    }),
  "acris trace ls",
  "acris trace ls --agent jira --limit 5    # jira's 5 newest traces",
);

examples(
  trace
    .command("show")
    .description("Print one trace as a tree of its steps: model calls and tool calls")
    .argument("<id>", "A trace id, or its first 12 characters as `acris trace ls` prints them")
    .action(async (id: string) => {
      let traceId = id;
      if (id.length < 32) {
        const { traces } = await serverApi<{ traces: { trace_id: string }[] }>(process.cwd(), "/api/traces?limit=500");
        traceId = traces.find((t) => t.trace_id.startsWith(id))?.trace_id ?? id;
      }
      const result = await serverApi<{ traceId: string; spans: Span[] }>(process.cwd(), `/api/traces/${traceId}`);
      out(result, () => spanTree(result.spans));
    }),
  "acris trace show 3f9a2c1d7b4e",
);

// Every command takes --json, groups too, so `acris agent --json` lists the agent commands as JSON.
// It goes on each command, so it can follow the command's arguments.
for (const command of [program, ...everyCommand(program)]) {
  command.option("--json", "Print JSON");
  if (command.commands.length) continue;
  // Commander writes "[options] [agent]". The name comes first in every example, so the usage matches them.
  command.usage([...operands(command), "[options]"].join(" "));
  command.hook("preAction", (_, action) => {
    json = action.opts<{ json?: boolean }>().json ?? false;
    current = action;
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
  if (!server.configured) return `${dim("not set up")}  ${dim("Agents send no traces. Set `server.url` in acris.yaml to keep them.")}`;
  if (server.error) return `${red(server.running ? "error" : "not reachable")}  ${dim(server.url ?? "")}  ${server.error}`;
  return `${green("connected")}  ${dim(server.url ?? "")}`;
}

// --- errors ----------------------------------------------------------------------

/**
 * Prints the error with what to type next: the command's help on stderr, or with --json, the same help as
 * fields on stdout. Commander has already printed the message of its own parse errors.
 */
function report(error: unknown) {
  if (error instanceof CommanderError) {
    process.exitCode = error.exitCode;
    if (error.code === "commander.helpDisplayed" || error.code === "commander.version") return;
    const cmd = commandFor(process.argv.slice(2));
    if (!wantsJson) {
      // A group run with no command has printed its help already. Other parse errors print only their message.
      if (error.code !== "commander.help") cmd.outputHelp({ error: true });
      return;
    }
    const message = error.code === "commander.help" ? "Choose a command." : error.message.replace(/^error: /, "");
    console.log(JSON.stringify({ error: message, ...hintFor(cmd) }, null, 2));
    return;
  }
  process.exitCode = 1;
  const message = error instanceof Error ? error.message : String(error);
  const hint = error instanceof CliError ? error.hint : {};
  if (json || wantsJson) {
    console.log(JSON.stringify({ error: message, ...hint }, null, 2));
    return;
  }
  const colors = hasColors(process.stderr);
  console.error(red("error: ", colors) + marked(message, colors));
  // A hint with usage means the arguments were wrong, so the command's full help follows, as Commander does.
  if (hint.usage && current) current.outputHelp({ error: true });
  // The help ends with a blank line, and so does this line.
  if (hint.agents) console.error(marked(hint.agents.length ? `Your agents: ${hint.agents.join(", ")}` : NO_AGENTS, colors) + "\n");
}

/** The deepest command that the arguments name, such as `agent watch` for `acris agent watch jira`. */
function commandFor(args: string[]): Command {
  let cmd = program;
  for (const arg of args) {
    if (arg.startsWith("-")) continue;
    const next = cmd.commands.find((c) => c.name() === arg || c.aliases().includes(arg));
    if (!next) break;
    cmd = next;
  }
  return cmd;
}

/** What the command's help shows, as fields: usage, arguments, options, examples, and the commands of a group. */
function hintFor(cmd: Command): Hint {
  const help = cmd.createHelp();
  return {
    usage: usageOf(cmd),
    ...(cmd.registeredArguments.length
      ? { arguments: cmd.registeredArguments.map((a) => `${help.argumentTerm(a)}  ${a.description}`) }
      : {}),
    options: cmd.options.map((o) => `${o.flags}  ${help.optionDescription(o)}`),
    examples: EXAMPLES.get(cmd) ?? [],
    ...(cmd.commands.length ? { commands: cmd.commands.map((c) => `${pathOf(cmd)} ${commandTerm(c)}  ${c.description()}`) } : {}),
  };
}

const usageOf = (cmd: Command) => `${pathOf(cmd)} ${cmd.usage()}`;

/** The words that run the command, such as "acris agent watch". */
function pathOf(cmd: Command): string {
  const path: string[] = [];
  for (let c: Command | null = cmd; c; c = c.parent) path.unshift(c.name());
  return path.join(" ");
}

// --- main ----------------------------------------------------------------------

try {
  await program.parseAsync();
} catch (error) {
  report(error);
} finally {
  await service?.store.close();
}
