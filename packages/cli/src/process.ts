// Runs child processes, such as docker, git and the package manager, and collects their output.
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";

export type RunOptions = {
  cwd?: string;
  /** Extra env vars on top of the server's own. */
  env?: Record<string, string>;
  /** Called with each output line from stdout and stderr. */
  onLine?: (line: string) => void;
};

export type RunResult = { code: number; stdout: string; stderr: string };

/** Runs a command to completion. A missing binary resolves with code 127, like a shell. */
export function run(cmd: string, args: string[], opts: RunOptions = {}): Promise<RunResult> {
  return new Promise((done) => {
    const child = spawn(cmd, args, { cwd: opts.cwd, env: opts.env && { ...process.env, ...opts.env } });
    const stdout = collect(child.stdout, opts.onLine);
    const stderr = collect(child.stderr, opts.onLine);
    child.on("error", (error) => done({ code: 127, stdout: "", stderr: error.message }));
    child.on("close", async (code) => done({ code: code ?? 1, stdout: await stdout, stderr: await stderr }));
  });
}

/** Like run, but throws with the end of the output when the command fails. */
export async function runOk(cmd: string, args: string[], opts: RunOptions = {}): Promise<string> {
  const res = await run(cmd, args, opts);
  if (res.code !== 0) {
    const output = (res.stderr || res.stdout).trim().slice(-2000);
    throw new Error(output || `${cmd} ${args[0] ?? ""} failed with exit code ${res.code}`);
  }
  return res.stdout;
}

/** Whether a command is on PATH. */
export function hasCommand(cmd: string): boolean {
  return spawnSync(cmd, ["--version"], { stdio: "ignore" }).status === 0;
}

async function collect(stream: Readable, onLine?: (line: string) => void): Promise<string> {
  let all = "";
  for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
    all += line + "\n";
    onLine?.(line);
  }
  return all;
}
