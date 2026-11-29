// Drives the docker CLI instead of the Engine API, so it works the same with
// Docker Desktop, OrbStack and Colima.
import { spawn } from "node:child_process";
import { PassThrough, Readable } from "node:stream";
import { run, runOk, type RunOptions, type RunResult } from "./process.ts";

export type ContainerInfo = {
  id: string;
  name: string;
  state: string; // running, exited, created, restarting, ...
  status: string; // human text, e.g. "Up 3 minutes (healthy)"
  labels: Record<string, string>;
};

/** Runs the docker CLI. Pass secrets in `env` and as bare `-e KEY` args, so they stay out of `ps`. */
export function docker(args: string[], opts: Omit<RunOptions, "cwd"> = {}): Promise<RunResult> {
  return run("docker", args, opts);
}

export function dockerOk(args: string[], opts: Omit<RunOptions, "cwd"> = {}): Promise<string> {
  return runOk("docker", args, opts);
}

let availability: { problem: string | null; at: number } | undefined;

/**
 * Why Docker cannot be used, with the next step to take, or null when it works.
 * `docker info` takes a few hundred ms, and the agent list polls it, so the answer is cached briefly.
 */
export async function dockerProblem(): Promise<string | null> {
  if (availability && Date.now() - availability.at < 5000) return availability.problem;
  const res = await docker(["info", "--format", "{{.ServerVersion}}"]);
  let problem: string | null = null;
  if (res.code === 127) problem = "Docker is not installed. Install Docker Desktop, OrbStack or Docker Engine, then try again.";
  else if (/permission denied/i.test(res.stderr))
    problem = "This user has no access to Docker. On Linux, add the user to the docker group.";
  else if (res.code !== 0) problem = "Docker is not running. Start it, then try again.";
  availability = { problem, at: Date.now() };
  return problem;
}

export async function dockerAvailable(): Promise<boolean> {
  return (await dockerProblem()) === null;
}

/** Thrown before a command that needs Docker, so the user reads the fix instead of Docker's raw error. */
export class DockerUnavailableError extends Error {}

export async function requireDocker(): Promise<void> {
  const problem = await dockerProblem();
  if (problem) throw new DockerUnavailableError(problem);
}

export async function listContainers(): Promise<ContainerInfo[]> {
  const out = await dockerOk(["ps", "-a", "--filter", "label=ai.acris.agent", "--format", "{{json .}}"]);
  return out
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const c = JSON.parse(line) as { ID: string; Names: string; State: string; Status: string; Labels: string };
      return { id: c.ID, name: c.Names, state: c.State, status: c.Status, labels: parseLabels(c.Labels) };
    });
}

export async function imageExists(tag: string): Promise<boolean> {
  return (await docker(["image", "inspect", tag, "--format", "{{.Id}}"])).code === 0;
}

export async function removeContainer(name: string): Promise<void> {
  await docker(["rm", "-f", name]);
}

/** Streams `docker logs` with stdout and stderr merged. Cancelling the stream kills the process. */
export function logStream(name: string, opts: { follow: boolean; tail: number }): ReadableStream<Uint8Array> {
  const args = ["logs", "--tail", String(opts.tail), ...(opts.follow ? ["-f"] : []), name];
  const child = spawn("docker", args, { stdio: ["ignore", "pipe", "pipe"] });
  const merged = new PassThrough();
  child.stdout.pipe(merged, { end: false });
  child.stderr.pipe(merged, { end: false });
  child.on("close", () => merged.end());
  child.on("error", (error) => merged.destroy(error));
  merged.on("close", () => child.kill());
  return Readable.toWeb(merged) as ReadableStream<Uint8Array>;
}

function parseLabels(raw: string): Record<string, string> {
  const labels: Record<string, string> = {};
  for (const pair of raw ? raw.split(",") : []) {
    const i = pair.indexOf("=");
    if (i > 0) labels[pair.slice(0, i)] = pair.slice(i + 1);
  }
  return labels;
}
