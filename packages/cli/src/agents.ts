// The service behind every agent command. The CLI and the desktop app both call it, so they behave the same.
// It drives Docker directly and needs no server.
import { userInfo } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { readAgentConfig, readAgentEnv, setAgentVersion, type LocalAgent } from "./agent-config.ts";
import {
  docker,
  dockerAvailable,
  dockerOk,
  imageExists,
  listContainers,
  logStream,
  removeContainer,
  requireDocker,
  type ContainerInfo,
} from "./docker.ts";
import { installDependencies, PACKED_AGENT_DIR } from "./install.ts";
import { DOCKERFILE } from "./paths.ts";
import { isPortFree } from "./ports.ts";
import { scaffoldAgent, type ScaffoldInput } from "./scaffold.ts";
import { serverConnection, traceEnv } from "./server.ts";
import type { DeploymentRow, Store, VersionRow } from "./store.ts";
import { bumpSemver, contentHash, gitSha } from "./versioning.ts";
import { listAgents } from "./workspace.ts";

/** A release runs a built version. A dev container runs the working copy. */
type Mode = "release" | "dev";

export type AgentStatus = "stopped" | "building" | "starting" | "running" | "unhealthy" | "error" | "unknown";

export type AgentView = LocalAgent & {
  status: AgentStatus;
  statusText: string | null;
  mode: Mode | null;
  runningVersion: string | null;
  port: number;
  missingEnv: string[];
  manifest: Manifest | null;
};

export type Manifest = {
  name: string;
  description: string;
  version: string;
  model: { provider: string; id: string };
  tools: { name: string; description: string; inputSchema: unknown }[];
};

export class NotFoundError extends Error {}
export class ConflictError extends Error {}

/** The environment that `acris start` deploys to. Deployments record it, so other environments can follow. */
export const ENV = "local";
const FIRST_PORT = 8100;

const containerName = (agent: string, mode: Mode) => (mode === "dev" ? `acris-${agent}-dev` : `acris-${agent}`);
const imageTag = (agent: string, version: string) => `acris/${agent}:${version}`;

/** Creates, builds, runs and versions the agents of one workspace. */
export class AgentService {
  private building = new Set<string>();
  private portQueue: Promise<unknown> = Promise.resolve();

  readonly store: Store;
  readonly workspace: string;

  constructor(store: Store, workspace: string) {
    this.store = store;
    this.workspace = workspace;
  }

  async list(): Promise<AgentView[]> {
    const [agents, containers] = await Promise.all([listAgents(this.workspace), this.containers()]);
    return Promise.all(agents.map((a) => this.view(a, containers)));
  }

  async get(name: string): Promise<AgentView> {
    return this.view(await this.find(name), await this.containers());
  }

  async find(name: string): Promise<LocalAgent> {
    const agent = (await listAgents(this.workspace)).find((a) => a.name === name);
    if (!agent) throw new NotFoundError(`Agent "${name}" not found in ${this.workspace}.`);
    return agent;
  }

  async create(input: ScaffoldInput, onLine?: (l: string) => void): Promise<AgentView> {
    const agent = await scaffoldAgent(this.workspace, input, onLine);
    await this.port(agent);
    return this.view(agent, []);
  }

  /** `bump: "auto"` bumps the patch version only when the code changed since that version was built. */
  async build(name: string, opts: { bump?: "major" | "minor" | "patch" | "auto" } = {}, onLine?: (l: string) => void) {
    const agent = await this.find(name);
    await requireDocker();
    if (this.building.has(name)) throw new ConflictError(`"${name}" is already building.`);
    this.building.add(name);
    try {
      if (opts.bump && opts.bump !== "auto") setSemver(agent.dir, bumpSemver(readAgentConfig(agent.dir).version, opts.bump), onLine);
      let semver = readAgentConfig(agent.dir).version;

      await this.install(agent, onLine);
      const hash = await contentHash(agent.dir);
      const builtFromOtherCode = async () => (await this.store.versionsBySemver(name, semver)).some((v) => v.content_hash !== hash);
      if (await builtFromOtherCode()) {
        if (opts.bump !== "auto") {
          throw new ConflictError(
            `Version ${semver} was already built from different code. Versions are immutable; bump it with --bump patch.`,
          );
        }
        while (await builtFromOtherCode()) semver = bumpSemver(semver, "patch");
        setSemver(agent.dir, semver, onLine);
      }

      const version = `${semver}-${hash}`;
      const tag = imageTag(name, version);
      if ((await this.store.version(name, version)) && (await imageExists(tag))) {
        onLine?.(`${version} is already built from this code.`);
        return { version, reused: true };
      }

      const sha = await gitSha(agent.dir);
      // prettier-ignore
      await this.dockerBuild(agent, "release", [
        "-t", tag, "-t", imageTag(name, "latest"),
        "--build-arg", `AGENT_VERSION=${version}`,
        "--build-arg", `GIT_SHA=${sha ?? ""}`,
        "--build-arg", `BUILD_TIME=${new Date().toISOString()}`,
      ], onLine);

      await this.store.addVersion({ agent: name, version, semver, content_hash: hash, git_sha: sha, image: tag, created_at: Date.now() });
      return { version, reused: false };
    } finally {
      this.building.delete(name);
    }
  }

  /**
   * Starts the agent in the background. Without a version, it builds the code first, so the latest change runs.
   * Unchanged code reuses its image. Starting a running agent restarts it.
   */
  async start(name: string, opts: { version?: string } = {}, onLine?: (l: string) => void) {
    const version = opts.version ?? (await this.build(name, { bump: "auto" }, onLine)).version;
    return this.deploy(name, version, "start");
  }

  /** Starts a built version and records the deployment. */
  private async deploy(name: string, version: string, action: "start" | "rollback") {
    const agent = await this.find(name);
    await requireDocker();
    const tag = imageTag(name, version);
    if (!(await imageExists(tag))) throw new NotFoundError(`Image ${tag} not found. Build it again with \`acris build\`.`);

    const port = await this.startContainer(agent, { mode: "release", version, image: tag });
    const deployment = await this.recordDeployment(name, action, version, port);
    return { version, port, deployment };
  }

  /**
   * Runs the working copy without creating a version. With `watch`, the agent folder is mounted
   * into the container and `bun --watch` reloads on save. The CLI follows the logs and calls stop on Ctrl+C.
   */
  async dev(name: string, opts: { watch?: boolean } = {}, onLine?: (l: string) => void) {
    const agent = await this.find(name);
    await requireDocker();
    const tag = imageTag(name, "dev");
    await this.install(agent, onLine);
    await this.dockerBuild(agent, opts.watch ? "dev" : "release", ["-t", tag, "--build-arg", "AGENT_VERSION=dev"], onLine);
    // The anonymous volume keeps the image's Linux node_modules in place of the host's.
    const mounts = opts.watch ? ["-v", `${agent.dir}:/app/agent:ro`, "-v", "/app/agent/node_modules"] : [];
    const port = await this.startContainer(agent, { mode: "dev", version: "dev", image: tag, args: mounts });
    return { port, url: `http://127.0.0.1:${port}` };
  }

  async stop(name: string) {
    await this.find(name);
    await requireDocker();
    await removeContainers(name);
    await this.recordDeployment(name, "stop", null, null);
  }

  async rollback(name: string, opts: { to?: string } = {}) {
    const history = (await this.store.deployments(name, ENV)).filter((d) => d.action !== "stop" && d.version);
    const current = history[0]?.version;
    const target = opts.to ?? history.find((d) => d.version !== current)?.version;
    if (!target) throw new ConflictError(`"${name}" has no earlier version to roll back to.`);
    if (!(await this.store.version(name, target))) throw new NotFoundError(`Version ${target} of "${name}" not found.`);
    return this.deploy(name, target, "rollback");
  }

  async history(name: string): Promise<{ versions: VersionRow[]; deployments: DeploymentRow[]; current: string | null }> {
    await this.find(name);
    const deployments = await this.store.deployments(name, ENV);
    const last = deployments[0];
    return {
      versions: await this.store.versions(name),
      deployments,
      current: last && last.action !== "stop" ? last.version : null,
    };
  }

  private async install(agent: LocalAgent, onLine?: (l: string) => void) {
    onLine?.("Installing dependencies…");
    await installDependencies(this.workspace, agent.dir, onLine);
  }

  private recordDeployment(name: string, action: DeploymentRow["action"], version: string | null, port: number | null) {
    return this.store.addDeployment({ agent: name, env: ENV, action, version, port, actor: userInfo().username });
  }

  /** Replaces the agent's container with a new one and waits until it is healthy. */
  private async startContainer(agent: LocalAgent, opts: { mode: Mode; version: string; image: string; args?: string[] }): Promise<number> {
    await removeContainers(agent.name);
    const port = await this.freePort(agent);
    const env = this.containerEnv(agent);
    // A dev container is removed when it stops, so nothing is left after Ctrl+C.
    const lifecycle = opts.mode === "dev" ? ["--rm", "--init"] : [];
    // prettier-ignore
    await dockerOk([
      "run", "-d", ...lifecycle,
      "--name", containerName(agent.name, opts.mode),
      "--label", `ai.acris.agent=${agent.name}`,
      "--label", `ai.acris.mode=${opts.mode}`,
      "--label", `ai.acris.version=${opts.version}`,
      "-p", `127.0.0.1:${port}:8080`,
      "--add-host", "host.docker.internal:host-gateway",
      ...(opts.args ?? []),
      ...Object.keys(env).flatMap((k) => ["-e", k]),
      opts.image,
    ], { env });
    await this.waitHealthy(agent.name, port, opts.mode);
    await this.refreshManifest(agent.name);
    return port;
  }

  /** Builds with the shared Dockerfile. The agent folder is the context. The packed agent package, if any, is a second one. */
  private async dockerBuild(agent: LocalAgent, target: Mode, args: string[], onLine?: (l: string) => void) {
    // prettier-ignore
    await dockerOk([
      "build", "--progress=plain", "--target", target, "-f", DOCKERFILE,
      "--build-context", `agent-package=${join(this.workspace, PACKED_AGENT_DIR)}`,
      "--build-arg", `AGENT_NAME=${agent.name}`,
      "--build-arg", `AGENT_DESCRIPTION=${agent.description}`,
      ...args,
      agent.dir,
    ], { onLine });
  }

  /** Base URL and auth header for calling an agent container. */
  async target(name: string): Promise<{ url: string; headers: Record<string, string> }> {
    const agent = await this.find(name);
    const key = readAgentEnv(agent.dir).ACRIS_API_KEY;
    return {
      url: `http://127.0.0.1:${await this.port(agent)}`,
      headers: key ? { authorization: `Bearer ${key}` } : {},
    };
  }

  private async refreshManifest(name: string): Promise<Manifest | null> {
    const { url, headers } = await this.target(name);
    try {
      const res = await fetch(`${url}/v1/agent`, { headers, signal: AbortSignal.timeout(3000) });
      if (!res.ok) return null;
      const manifest = (await res.json()) as Manifest;
      await this.store.set(`manifest:${name}`, manifest);
      return manifest;
    } catch {
      return null;
    }
  }

  /**
   * Env for `acris dev` and `acris start`. acris.yaml is read at each start, so a new server.url applies to the
   * next start. The agent's .env wins, so it can send traces elsewhere.
   */
  private containerEnv(agent: LocalAgent): Record<string, string> {
    return { ...traceEnv(serverConnection(this.workspace)), ...readAgentEnv(agent.dir) };
  }

  /** The output of the agent's container, the dev one when that is running. */
  async logs(name: string, opts: { follow: boolean; tail: number }): Promise<ReadableStream<Uint8Array>> {
    await requireDocker();
    const agent = await this.get(name);
    return logStream(containerName(name, agent.mode ?? "release"), opts);
  }

  /**
   * The agent's host port: "acris.port" from package.json, or the port it had before, so its URL stays the same.
   * A new agent gets the first port no other agent has.
   */
  port(agent: LocalAgent): Promise<number> {
    return this.portTask(async (ports) => agent.port ?? ports[agent.name] ?? this.assignPort(ports, agent.name));
  }

  /** Like `port`, but moves the agent to the next free port when another program listens on its own. */
  private freePort(agent: LocalAgent): Promise<number> {
    return this.portTask(async (ports) => {
      if (agent.port) {
        if (await isPortFree(agent.port)) return agent.port;
        throw new ConflictError(`Port ${agent.port} is in use. Free it or change "acris.port" in ${agent.name}/package.json.`);
      }
      const current = ports[agent.name];
      return current && (await isPortFree(current)) ? current : this.assignPort(ports, agent.name, isPortFree);
    });
  }

  /** Runs one port change at a time. Otherwise two new agents listed together could get the same port. */
  private portTask(work: (ports: Record<string, number>) => Promise<number>): Promise<number> {
    const task = this.portQueue.then(async () => work((await this.store.get<Record<string, number>>("ports")) ?? {}));
    this.portQueue = task.catch(() => {});
    return task;
  }

  /** Stores the first port that no other agent has. With `isFree`, the port must also be free on this machine. */
  private async assignPort(ports: Record<string, number>, name: string, isFree?: (port: number) => Promise<boolean>): Promise<number> {
    const pinned = (await listAgents(this.workspace)).filter((a) => a.name !== name).map((a) => a.port);
    const taken = new Set([
      ...Object.entries(ports)
        .filter(([n]) => n !== name)
        .map(([, p]) => p),
      ...pinned,
    ]);
    let port = FIRST_PORT;
    while (taken.has(port) || (isFree && !(await isFree(port)))) port++;
    await this.store.set("ports", { ...ports, [name]: port });
    return port;
  }

  private async waitHealthy(name: string, port: number, mode: Mode) {
    const container = containerName(name, mode);
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(1000) });
        if (res.ok) return;
      } catch {
        // not listening yet
      }
      const inspect = await docker(["inspect", "-f", "{{.State.Status}}", container]);
      const state = inspect.stdout.trim();
      if (inspect.code !== 0 || state === "exited" || state === "dead") break;
      await sleep(300);
    }
    const logs = await docker(["logs", "--tail", "30", container]);
    throw new Error(`"${name}" did not become healthy.\n${(logs.stdout + logs.stderr).trim()}`);
  }

  private async containers(): Promise<ContainerInfo[] | null> {
    if (!(await dockerAvailable())) return null;
    return listContainers();
  }

  private async view(agent: LocalAgent, containers: ContainerInfo[] | null): Promise<AgentView> {
    const c = containers?.find((x) => x.name === containerName(agent.name, "release") || x.name === containerName(agent.name, "dev"));
    const env = readAgentEnv(agent.dir);
    return {
      ...agent,
      status: this.building.has(agent.name) ? "building" : containers === null ? "unknown" : statusOf(c),
      statusText: c?.status ?? null,
      mode: c ? (c.labels["ai.acris.mode"] === "dev" ? "dev" : "release") : null,
      runningVersion: c && c.state === "running" ? (c.labels["ai.acris.version"] ?? "dev") : null,
      port: await this.port(agent),
      missingEnv: agent.env.filter((k) => !env[k]),
      manifest: (await this.store.get<Manifest>(`manifest:${agent.name}`)) ?? null,
    };
  }
}

/** Removes the agent's container in either mode, because only one of them exists at a time. */
async function removeContainers(agent: string) {
  await removeContainer(containerName(agent, "release"));
  await removeContainer(containerName(agent, "dev"));
}

function setSemver(dir: string, version: string, onLine?: (l: string) => void) {
  setAgentVersion(dir, version);
  onLine?.(`Bumped version to ${version}`);
}

function statusOf(c: ContainerInfo | undefined): AgentStatus {
  if (!c) return "stopped";
  if (c.state === "running") {
    if (c.status.includes("health: starting")) return "starting";
    if (c.status.includes("unhealthy")) return "unhealthy";
    return "running";
  }
  // 137 and 143 are SIGKILL and SIGTERM, i.e. a normal stop.
  const code = c.status.match(/Exited \((\d+)\)/)?.[1];
  return code && !["0", "137", "143"].includes(code) ? "error" : "stopped";
}
