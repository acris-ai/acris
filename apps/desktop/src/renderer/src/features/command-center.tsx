/**
 * The command center on dummy data: the Acris platform on Kubernetes, as docs/ROADMAP.md plans it.
 * It keeps the full design in view while the real command center (command-center/page.tsx) grows into it.
 * The canvas shows how requests flow. The board shows the state of each part at a glance.
 * Both open the same detail panel. The styles and parts it shares with the live page are in command-center/.
 */
import {
  ActivityIcon,
  BotIcon,
  CableIcon,
  CalendarClockIcon,
  ChevronDownIcon,
  ClipboardListIcon,
  CpuIcon,
  EyeOffIcon,
  FingerprintIcon,
  FlameIcon,
  GaugeIcon,
  GlobeIcon,
  GitPullRequestIcon,
  HardHatIcon,
  HardDriveIcon,
  InboxIcon,
  KeyRoundIcon,
  LaptopIcon,
  LifeBuoyIcon,
  LockKeyholeIcon,
  MonitorIcon,
  NewspaperIcon,
  PackageIcon,
  PlugIcon,
  RocketIcon,
  RouteIcon,
  ScaleIcon,
  ScrollTextIcon,
  ServerIcon,
  ShieldCheckIcon,
  SquareTerminalIcon,
  UsersIcon,
  WebhookIcon,
  WorkflowIcon,
  XIcon,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from "react";
import { Icon } from "./command-center/icon";
import { CSS, SANS } from "./command-center/styles";
import {
  AttentionMenu,
  curve,
  DemoSwitch,
  Dot,
  Fields,
  isAlert,
  Section,
  Segmented,
  Stat,
  StatusText,
  Tile,
  TONE_COLOR,
  ZoomControls,
  type Alert as SharedAlert,
  type Mode,
  type Tone,
} from "./command-center/ui";

// ─── Types ──────────────────────────────────────────────────────────────────

type Col = "entry" | "control" | "agents" | "data" | "vendors" | "local" | "gcp" | "gcp2" | "gcp3";
/** Keys into BRAND for the language a service is built with. */
type Runtime = "typescript" | "python" | "nodedotjs" | "rust" | "go";
type Kind = "entry" | "service" | "agent" | "mcp" | "vendor";
type Effect = "allow" | "approve" | "deny";
type PodStatus = "Running" | "CrashLoopBackOff" | "Pending";
type TaskStatus = "running" | "waiting" | "failed" | "queued";
type Tab = "overview" | "replicas" | "deployments" | "logs";

type Pod = { name: string; status: PodStatus; node: string; zone: string; restarts: number; age: string; cpu: number; mem: number; memLimit: number; note?: string };
type Attachment = { icon: LucideIcon | string; label: string; value: string; fill?: number };
type Task = { id: string; title: string; status: TaskStatus; step: string; age: string; actor: string; source: string; trace: string };
type Deploy = { version: string; status: "Active" | "Removed" | "Failed" | "Rolled back"; message: string; author: string; age: string };
type Access = { server: string; tools: string; effect: Effect };
/** A process inside a service that the canvas can expand. */
type Part = { name: string; short: string; icon: LucideIcon; kind: string; main: string; quiet: string; pods?: Pod[]; tone?: Tone };
type Usage = { runs: string; p95: string; errors: string; tokens: string; spend: number; budget: number };

type NodeDef = {
  id: string;
  kind: Kind;
  col: Col;
  name: string;
  sub: string;
  icon: LucideIcon | string;
  runtime?: Runtime;
  tone: Tone;
  status: string;
  about: string;
  metrics?: string[];
  version?: string;
  pods?: Pod[];
  attachments?: Attachment[];
  fields?: [string, string][];
  deploys?: Deploy[];
  model?: string;
  /** What the card says once the approval it waits on is settled. */
  resumed?: string;
  triggers?: string[];
  access?: Access[];
  tasks?: Task[];
  usage?: Usage;
  sandbox?: boolean;
  /** How many runs the agent takes at once. */
  slots?: number;
  /** Runs on a developer machine, not in the cluster. */
  local?: boolean;
  remote?: boolean;
  parts?: Part[];
  /** One plain sentence on the current state. It leads the detail panel. */
  summary?: string;
  /** The board names the problem with this when the node is the most urgent one. */
  headline?: string;
  /** The two lines a service card shows on the canvas. */
  main?: string;
  quiet?: string;
};

type Approval = { id: number; agent: string; user: string; server: string; tool: string; input: string; waited: string; expires: string; trace: string; channel: string };

// ─── Dummy platform ─────────────────────────────────────────────────────────

const POD_SUFFIX = ["x2kqp", "m8d4t", "r7wzn", "k2x7p", "b9fhc", "q4lsv", "t6ngj", "h3pzr", "w5cxa", "z8mke", "f1vqd", "n7rjs", "c4gyu", "p9tbe", "v3hwl", "j6sko"];
let podSeq = 0;

function pods(name: string, hash: string, count: number, patch: Partial<Pod>[] = []): Pod[] {
  return Array.from({ length: count }, (_, i) => ({
    name: `${name}-${hash}-${POD_SUFFIX[podSeq++ % POD_SUFFIX.length]}`,
    status: "Running" as const,
    node: `acris-k8s-worker-${["03", "07", "11"][i % 3]}`,
    zone: `dc1-rack-${"abc"[i % 3]}`,
    restarts: 0,
    age: "2d 4h",
    cpu: 14 + ((i * 23 + name.length * 7) % 48),
    mem: 280 + ((i * 97 + name.length * 31) % 420),
    memLimit: 1024,
    ...patch[i],
  }));
}

const dep = (version: string, status: Deploy["status"], message: string, author: string, age: string): Deploy => ({ version, status, message, author, age });

const ENTRIES: NodeDef[] = [
  {
    id: "slack", kind: "entry", col: "entry", name: "Slack", sub: "#incidents, #eng-help, DMs", icon: "slack", tone: "ok", status: "Socket Mode connected",
    about: "A mention of @acris or a DM starts a run. The Slack service holds a Socket Mode connection, so events arrive without a public URL. Replies and approval buttons go back to the same thread.",
    fields: [["Workspace", "acris.slack.com"], ["Messages today", "486"], ["Mapped users", "61 of 64"], ["Connection", "Socket Mode, two-way"]],
  },
  {
    id: "desktop", kind: "entry", col: "entry", name: "Desktop app", sub: "14 people signed in", icon: MonitorIcon, tone: "ok", status: "OIDC sign-in",
    about: "Engineers chat with agents, read traces and settle approvals here. Each person signs in with OIDC, so an agent acts for a verified person.",
    fields: [["Sign-in", "Okta OIDC with PKCE"], ["Chats today", "212"], ["People signed in", "14"]],
  },
  {
    id: "cli", kind: "entry", col: "entry", name: "acris CLI", sub: "3 sessions", icon: SquareTerminalIcon, tone: "ok", status: "OIDC device flow",
    about: "Builds, deploys and rolls back agents. It calls the same API as the desktop app.",
    fields: [["Last command", "acris deploy pr-reviewer --env prod"], ["Run by", "lchen@acris.dev, 38m ago"], ["Sessions", "3"]],
  },
  {
    id: "webhooks", kind: "entry", col: "entry", name: "Webhooks", sub: "GitHub, Linear, Sentry", icon: WebhookIcon, tone: "ok", status: "All signatures valid",
    about: "Signed webhooks start runs for new pull requests, Linear issues with the agent label and new Sentry alerts. A webhook run has no person behind it, so the agent acts as itself.",
    fields: [["Deliveries today", "1,284"], ["Rejected signatures", "0"], ["Sources", "GitHub App, Linear, Sentry"]],
  },
  {
    id: "actions", kind: "entry", col: "entry", name: "GitHub Actions", sub: "Deploys on merge to main", icon: "githubactions", tone: "ok", status: "Last deploy succeeded",
    about: "On every merge to main, a workflow builds the image, pushes it to Artifact Registry and asks acris-server to deploy it. The workflow signs in with GitHub OIDC, so it holds no long-lived key.",
    fields: [["Last run", "Deploy pr-reviewer 1.8.2, 38m ago"], ["Runs today", "23"], ["Sign-in", "GitHub OIDC to Workload Identity"]],
  },
  {
    id: "schedules", kind: "entry", col: "entry", name: "Schedules", sub: "4 cron jobs, next at 02:00", icon: CalendarClockIcon, tone: "ok", status: "Last runs succeeded",
    about: "Cron schedules start runs with no person present. The agent then acts as itself.",
    fields: [["On-call digest", "0 8 * * 1-5"], ["Release manager", "0 16 * * 1-4"], ["Minions", "0 2 * * *, dependency bumps"], ["Incident responder", "*/30 * * * *, alert sweep"]],
  },
];

/** Entry points that reach acris-server over the internet, through Cloudflare. Slack uses Socket Mode and schedules run in the cluster. */
const PUBLIC_ENTRIES = new Set(["desktop", "cli", "webhooks", "actions"]);

const CLOUDFLARE: NodeDef = {
  id: "cloudflare", kind: "vendor", col: "entry", name: "Cloudflare", sub: "api.acris.dev", icon: "cloudflare", tone: "ok", status: "Healthy", metrics: ["1.9k requests an hour"],
  about: "The public front door for api.acris.dev. It ends TLS and applies the firewall rules, then forwards requests through a Cloudflare Tunnel to acris-server. The cluster opens no inbound port.",
  fields: [["Hostname", "api.acris.dev"], ["Tunnel", "cloudflared, 2 replicas in acris-k8s"], ["Firewall", "Managed rules, 14 requests blocked today"], ["Webhooks", "Allowed from GitHub, Linear and Sentry ranges only"]],
};

const SLACK_LISTENERS = pods("slack-listener", "4b7d9c2e1", 2);
const SLACK_WORKERS = pods("slack-worker", "8e2f6a1c3", 3);

const CONTROL: NodeDef[] = [
  {
    id: "slack-service", kind: "service", col: "control", name: "Slack service", sub: "Socket Mode to acris.slack.com", icon: "slack", runtime: "typescript", tone: "ok", status: "Healthy",
    metrics: ["486 events today", "No backlog"], main: "486 events today", quiet: "No backlog", version: "0.9.2-4ac1e07",
    pods: [...SLACK_LISTENERS, ...SLACK_WORKERS],
    parts: [
      { name: "slack-listener", short: "Listener", icon: CableIcon, kind: "Deployment", main: "2 sockets open", quiet: "Socket Mode, each event acked within 3 s", pods: SLACK_LISTENERS },
      { name: "slack-events", short: "Pub/Sub", icon: InboxIcon, kind: "Google Cloud Pub/Sub", main: "6 a minute, no backlog", quiet: "The oldest message waited 0.3 s" },
      { name: "slack-workers", short: "3 workers", icon: WorkflowIcon, kind: "Deployment", main: "2 of 3 busy", quiet: "Each worker starts the agent run and posts the reply", pods: SLACK_WORKERS },
    ],
    summary: "Connected to Slack. Events reach an agent in under a second.",
    about: "Holds the Socket Mode connection to Slack. The listener puts each event on a Pub/Sub topic. A worker takes the event, gets a user token for the Slack user, starts the agent run and posts the reply to the thread.",
    fields: [["Slack app", "Acris, A07F2K9L1"], ["Topic", "acris-prod/slack-events"], ["Subscription", "slack-workers, 60 s ack deadline"], ["Dead letters", "slack-events-dlq, empty"]],
    deploys: [dep("0.9.2-4ac1e07", "Active", "Post approval buttons in threads", "dkim", "4d"), dep("0.9.1-2b8f3d0", "Removed", "Retry posts on Slack 429", "omar-h", "11d")],
  },
  {
    id: "server", kind: "service", col: "control", name: "acris-server", sub: "api.acris.dev", icon: ServerIcon, runtime: "typescript", tone: "ok", status: "Healthy",
    metrics: ["184 req/min", "p95 38 ms", "0.02% 5xx"], main: "184 req/min", quiet: "p95 38 ms, 0.02% errors", version: "1.4.0-3e9a1c2", pods: pods("acris-server", "5d7c9b8f4", 2),
    about: "The control plane. It serves the API for the app and the CLI, proxies chats to agents, keeps versions and deployments, and deploys agents with Helm.",
    fields: [["Image", "europe-west1-docker.pkg.dev/acris-prod/images/server:1.4.0"], ["Routes", "/api/* · /v1/traces · /.well-known/jwks.json"], ["Deployer", "Helm · one Deployment per agent version"], ["State", "postgres · database acris"]],
    deploys: [dep("1.4.0-3e9a1c2", "Active", "Send approval requests to Slack", "dkim", "3d"), dep("1.3.2-a07d5e1", "Removed", "Fix SSE proxy back-pressure", "omar-h", "9d")],
  },
  {
    id: "identity", kind: "service", col: "control", name: "identity", sub: "token issuer in acris-server", icon: KeyRoundIcon, runtime: "typescript", tone: "ok", status: "Healthy",
    metrics: ["9 agent tokens", "37 user tokens/h"], main: "Signs agent and user tokens", quiet: "Okta OIDC, ES256 key 41 days old",
    attachments: [
      { icon: "okta", label: "okta", value: "acris.okta.com · OIDC" },
      { icon: KeyRoundIcon, label: "ES256 key", value: "kid 7c1e…a90 · 41 days" },
    ],
    about: "Signs the tokens agents present to the gateway. An agent token names the agent and stops working when its pod stops. A user token names the user as subject and the agent as actor (RFC 8693) and lives five minutes.",
    fields: [["Issuer", "https://api.acris.dev"], ["Audience", "acris-gateway"], ["Public keys", "/.well-known/jwks.json"], ["Identity provider", "Okta · OIDC"]],
  },
  {
    id: "postgres", kind: "service", col: "gcp", name: "postgres", sub: "Cloud SQL", icon: "postgresql", tone: "ok", status: "Healthy",
    metrics: ["42 connections", "p95 3 ms"], main: "42 connections", quiet: "18.4 of 50 GB used",
    attachments: [{ icon: HardDriveIcon, label: "pgdata", value: "18.4 / 50 GB", fill: 0.37 }],
    about: "Control plane state in Cloud SQL: versions, deployments, approvals and the id of each agent's active token. The model gateway keeps its limits and its audit log here too.",
    fields: [["acris.deployments", "3,904 rows"], ["acris.audit", "2.81M rows"], ["model_gateway.limits", "214 rows"], ["model_gateway.audit", "9.6M rows"], ["Backups", "Daily, 7-day point-in-time recovery"]],
  },
  {
    id: "registry", kind: "service", col: "gcp", name: "Artifact Registry", sub: "Google Cloud", icon: PackageIcon, tone: "ok", status: "Healthy",
    metrics: ["212 images"], main: "212 images", quiet: "212 images, 31 GB",
    about: "Holds every image the cluster runs: acris-server, both gateways and each agent version. GitHub Actions pushes images here, and the cluster pulls them over a private connection.",
    fields: [["Repository", "europe-west1-docker.pkg.dev/acris-prod/images"], ["Images", "212"], ["Scanning", "On push, no critical findings"], ["Cleanup", "Keeps the last 20 versions of each image"]],
  },
  {
    id: "secrets", kind: "service", col: "gcp", name: "Secret Manager", sub: "Google Cloud", icon: LockKeyholeIcon, tone: "ok", status: "Healthy",
    metrics: ["38 secrets"], main: "38 secrets", quiet: "38 vendor keys",
    about: "Holds the vendor keys: Anthropic, OpenAI and every MCP credential. Only the two gateways can read them, so no agent ever holds a key.",
    fields: [["Project", "acris-prod"], ["Readers", "mcp-gateway, model-gateway"], ["Last rotation", "Sentry token, 9 days ago"]],
  },
  {
    id: "redis", kind: "service", col: "gcp2", name: "Redis", sub: "Memorystore", icon: "redis", tone: "ok", status: "Healthy",
    metrics: ["48k keys", "99.2% hits"], main: "48k keys", quiet: "1.1 of 4 GB used",
    attachments: [{ icon: HardDriveIcon, label: "memory", value: "1.1 / 4 GB", fill: 0.28 }],
    about: "Holds the model gateway's live counters: requests, tokens and spend per agent, person and team. Every key expires within a day. The limits themselves stay in Postgres.",
    fields: [["Tier", "Standard, 4 GB, replica in europe-west1-c"], ["Client", "model-gateway"], ["Hit rate", "99.2%"], ["Eviction", "volatile-ttl"]],
  },
  {
    id: "cloud-trace", kind: "service", col: "gcp3", name: "Cloud Trace", sub: "Google Cloud", icon: ActivityIcon, tone: "ok", status: "Healthy",
    metrics: ["4.6M spans today"], main: "4.6M spans today", quiet: "4.6M spans today, kept 30 days",
    about: "Stores every span for 30 days. The trace views in the desktop app read from it.",
    fields: [["Project", "acris-prod"], ["Retention", "30 days"], ["Spans today", "4.6M"], ["Writer", "otel-collector"]],
  },
  {
    id: "traces", kind: "service", col: "data", name: "otel-collector", sub: "OTLP/HTTP · :4318", icon: "opentelemetry", runtime: "go", tone: "ok", status: "Healthy",
    metrics: ["3.2k spans/min", "0 dropped"], main: "3.2k spans/min", quiet: "None dropped", version: "0.119.0-7d2f6a0", pods: pods("otel-collector", "6b8d7f9c5", 2),
    about: "Receives spans from every agent over OTLP and exports them to Cloud Trace. GenAI spans carry the model, the tokens and each tool call of a run.",
    fields: [["Receiver", "OTLP/HTTP on :4318"], ["Exporter", "googlecloud, to Cloud Trace"], ["Spans today", "4.6M"], ["Dropped", "0"]],
  },
];

function agent(a: Omit<NodeDef, "kind" | "col" | "sub"> & { sub?: string }): NodeDef {
  return { kind: "agent", col: "agents", sub: `acris-agents/${a.id}`, ...a };
}

const task = (id: string, title: string, status: TaskStatus, step: string, age: string, actor: string, source: string, trace = hexId(id)): Task => ({ id, title, status, step, age, actor, source, trace });
function hexId(seed: string) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h.toString(16).padStart(8, "0").slice(0, 8);
}

const AGENTS: NodeDef[] = [
  agent({
    id: "incident-responder", name: "Incident responder", icon: FlameIcon, runtime: "python", version: "2.3.0-9f1c2ab", model: "claude-opus-5-5", tone: "ok", slots: 8, status: "Healthy",
    summary: "Working on three incidents. One fix waits for your approval.",
    about: "Joins incidents from Sentry alerts and #incidents. It reads errors in Sentry, product metrics in PostHog and recent pull requests, then proposes a fix.",
    triggers: ["slack", "webhooks", "schedules"],
    pods: pods("incident-responder", "7c9f6d8b5", 3),
    access: [
      { server: "sentry", tools: "get_*, search_*, list_*", effect: "allow" },
      { server: "sentry", tools: "resolve_issue", effect: "approve" },
      { server: "posthog", tools: "query_*, get_*", effect: "allow" },
      { server: "github", tools: "get_*, search_*", effect: "allow" },
      { server: "notion", tools: "search, create_page", effect: "allow" },
    ],
    tasks: [
      task("run-8f21", "Investigate INC-2291, checkout latency", "running", "posthog.query_trends", "6m", "maya@acris.dev", "Sentry alert"),
      task("run-8f30", "Resolve INC-2288, payment webhook errors", "waiting", "Approval #3124", "40s", "maya@acris.dev", "Slack #incidents"),
      task("run-8f33", "Draft the INC-2284 postmortem", "running", "notion.create_page", "2m", "priya@acris.dev", "Slack #incidents"),
    ],
    usage: { runs: "38/h", p95: "41 s", errors: "0.8%", tokens: "280k/h", spend: 20.6, budget: 25 },
    deploys: [
      dep("2.3.0-9f1c2ab", "Active", "Ask before resolving incidents", "dkim", "2h"),
      dep("2.2.1-41d0e8f", "Removed", "Look up Sentry issues by release", "omar-h", "3d"),
      dep("2.2.0-be7731a", "Rolled back", "Use sonnet for alert triage", "dkim", "5d"),
    ],
  }),
  agent({
    id: "pr-reviewer", name: "PR reviewer", icon: GitPullRequestIcon, runtime: "nodedotjs", version: "1.8.2-04be7d1", model: "claude-sonnet-5-5", tone: "ok", slots: 8, status: "Healthy",
    summary: "Reviewing three pull requests. Two more are queued.",
    about: "Reviews every pull request in acris/web and acris/api. It can comment and request changes but cannot merge.",
    triggers: ["webhooks"],
    pods: pods("pr-reviewer", "6d8f9c7b4", 2),
    access: [
      { server: "github", tools: "get_*, list_*, create_review", effect: "allow" },
      { server: "github", tools: "merge_*", effect: "deny" },
    ],
    tasks: [
      task("run-90a2", "Review acris/web#4812", "running", "github.get_pull_request_files", "1m", "agent", "GitHub pull_request"),
      task("run-90a7", "Review acris/api#1290", "running", "github.create_review", "2m", "agent", "GitHub pull_request"),
      task("run-90b1", "Review acris/web#4815", "running", "Reading 14 changed files", "30s", "agent", "GitHub pull_request"),
      task("run-90b4", "Review acris/api#1291", "queued", "Waits for a free replica", "3m", "agent", "GitHub pull_request"),
      task("run-90b9", "Review acris/web#4816", "queued", "Waits for a free replica", "1m", "agent", "GitHub pull_request"),
    ],
    usage: { runs: "64/h", p95: "1m 52s", errors: "1.1%", tokens: "310k/h", spend: 9.4, budget: 30 },
    deploys: [
      dep("1.8.2-04be7d1", "Active", "Review large diffs in one pass", "lchen", "38m"),
      dep("1.8.1-6aa0c3e", "Removed", "Skip generated files", "lchen", "2d"),
      dep("1.8.0-b2f19d7", "Removed", "Post the summary as one review", "omar-h", "6d"),
    ],
  }),
  agent({
    id: "support-triage", name: "Support triage", icon: LifeBuoyIcon, runtime: "python", version: "0.9.4-c3d0e11", model: "claude-haiku-5-5", tone: "ok", slots: 8, status: "Healthy",
    summary: "Answering four questions from #eng-help and DMs.",
    about: "Answers #eng-help and turns reports into Linear issues with an owner, a severity and steps to reproduce. It looks up runbooks in Notion first.",
    triggers: ["slack", "desktop"],
    pods: pods("support-triage", "84b6c5d9f", 2),
    access: [
      { server: "linear", tools: "*", effect: "allow" },
      { server: "notion", tools: "search, get_page", effect: "allow" },
    ],
    tasks: [
      task("run-91c4", "Triage LIN-8823, CSV export broken for EU", "running", "linear.update_issue", "40s", "jon@acris.dev", "Slack #eng-help"),
      task("run-91c9", "Answer a question about SSO setup", "running", "notion.search", "15s", "omar@acris.dev", "Slack #eng-help"),
      task("run-91d0", "Triage LIN-8826, slow search on orders", "running", "linear.get_issue", "1m", "lee@acris.dev", "Desktop app"),
      task("run-91d2", "Explain API rate limits", "running", "notion.get_page", "20s", "jon@acris.dev", "Slack DM"),
    ],
    usage: { runs: "52/h", p95: "18 s", errors: "0.4%", tokens: "90k/h", spend: 3.1, budget: 10 },
    deploys: [dep("0.9.4-c3d0e11", "Active", "Link duplicate issues", "dkim", "1d"), dep("0.9.3-8e2a7b4", "Removed", "Answer from runbooks first", "dkim", "8d")],
  }),
  agent({
    id: "release-manager", name: "Release manager", icon: RocketIcon, runtime: "typescript", version: "1.2.0-77aa310", model: "claude-opus-5-5", tone: "warn", slots: 4, status: "Waiting for approval",
    summary: "Waiting for your approval to publish release v3.18.0.",
    resumed: "Publishing release v3.18.0",
    about: "Cuts releases, writes changelogs from merged pull requests and publishes releases on GitHub. Publishing needs a person to approve it.",
    triggers: ["schedules", "slack", "desktop"],
    pods: pods("release-manager", "5b7d9e6c8", 1),
    sandbox: true,
    access: [
      { server: "github", tools: "*", effect: "allow" },
      { server: "github", tools: "create_release", effect: "approve" },
      { server: "linear", tools: "*", effect: "allow" },
      { server: "notion", tools: "create_page", effect: "allow" },
    ],
    tasks: [
      task("run-8e77", "Publish release v3.18.0", "waiting", "Approval #3121", "3m", "lee@acris.dev", "Desktop app"),
      task("run-8e51", "Cut release branch for api v2.9.0", "running", "Build in sbx-3d8e", "11m", "agent", "Schedule, Mon to Thu 16:00"),
    ],
    usage: { runs: "6/h", p95: "4m 10s", errors: "0%", tokens: "40k/h", spend: 4.8, budget: 20 },
    deploys: [dep("1.2.0-77aa310", "Active", "Require approval to publish", "omar-h", "5d"), dep("1.1.4-0d3c8f2", "Removed", "Changelog from merged PRs", "omar-h", "12d")],
  }),
  agent({
    id: "minions", name: "Minions", icon: HardHatIcon, runtime: "typescript", version: "0.5.0-e5f9b20", model: "claude-opus-5-5", slots: 16, tone: "ok", status: "Healthy",
    summary: "Seven minions are coding right now. Two tasks are queued.",
    about: "Coding agents for the whole company. Each minion takes one task, works in its own gVisor sandbox and ends with a pull request. Commits record which minion wrote which lines.",
    triggers: ["slack", "webhooks", "schedules", "desktop"],
    pods: pods("minions", "9c4e7f5a2", 2),
    sandbox: true,
    access: [
      { server: "github", tools: "*", effect: "allow" },
      { server: "github", tools: "merge_*", effect: "deny" },
      { server: "linear", tools: "get_*, update_issue, create_comment", effect: "allow" },
    ],
    tasks: [
      task("run-93d1", "Fix CSV export encoding", "running", "Tests, 41 of 58 passed", "4m", "jon@acris.dev", "LIN-8823"),
      task("run-93a0", "Bump OpenTelemetry to 1.42", "running", "Pushed 3 commits", "52m", "agent", "Schedule, nightly"),
      task("run-93c4", "Add pagination to /v2/invoices", "running", "Writing tests", "18m", "maya@acris.dev", "Slack #eng-help"),
      task("run-93c9", "Move billing emails to MJML", "running", "Edited 9 of 12 templates", "26m", "omar@acris.dev", "LIN-8802"),
      task("run-93cf", "Remove the checkout_v1 flag", "running", "Found 14 usages", "7m", "priya@acris.dev", "Desktop app"),
      task("run-93d4", "Fix a typo in onboarding copy", "running", "Opening a pull request", "2m", "dana@acris.dev", "Slack DM"),
      task("run-93d8", "Raise test coverage of auth/session", "running", "Tests, 12 of 30 written", "33m", "lee@acris.dev", "LIN-8815"),
      task("run-93e2", "Quarantine payment spec", "queued", "Queued, 2 runs per person at most", "1m", "priya@acris.dev", "LIN-8791"),
      task("run-93e5", "Upgrade React Router to 7.4", "queued", "Waiting for a free minion", "1m", "jon@acris.dev", "LIN-8829"),
    ],
    usage: { runs: "26/h", p95: "14 min", errors: "6%", tokens: "1.9M/h", spend: 102.5, budget: 150 },
    deploys: [
      dep("0.5.0-e5f9b20", "Active", "Run Claude Code 2.4 in sandboxes", "lchen", "1d"),
      dep("0.4.9-91be0a3", "Failed", "Mount the pnpm store cache", "lchen", "1d"),
      dep("0.4.8-4c6d2e7", "Removed", "Attribute commits to the minion", "priya-r", "4d"),
    ],
  }),
  agent({
    id: "oncall-digest", name: "On-call digest", icon: NewspaperIcon, runtime: "python", version: "0.2.0-1b2c3d4", model: "claude-haiku-5-5", tone: "muted", slots: 2, status: "Idle, next run at 09:00",
    summary: "Idle. It posts the next digest to #oncall at 09:00.",
    about: "Posts a morning digest to #oncall: open incidents, top Sentry issues and yesterday's product numbers from PostHog.",
    triggers: ["schedules"],
    pods: pods("oncall-digest", "6f1a8b3d7", 1),
    access: [
      { server: "sentry", tools: "get_*, list_*", effect: "allow" },
      { server: "posthog", tools: "query_*", effect: "allow" },
    ],
    tasks: [],
    usage: { runs: "1/h", p95: "52 s", errors: "0%", tokens: "5k/h", spend: 0.4, budget: 5 },
    deploys: [dep("0.2.0-1b2c3d4", "Active", "Add top Sentry issues", "priya-r", "2w")],
  }),
  agent({
    id: "changelog-writer", name: "Changelog writer", icon: ScrollTextIcon, runtime: "typescript", sub: "acris dev on Lee's MacBook", version: "0.1.0-dev", model: "claude-sonnet-5-5",
    slots: 2, local: true, tone: "ok", status: "Running locally",
    summary: "Lee is building this agent on a laptop. It uses the same gateways as the agents in the cluster.",
    about: "A new agent in development. acris dev runs it on Lee's MacBook and connects it to the platform, so it gets real tokens, tools and traces before its first deploy.",
    triggers: ["desktop"],
    access: [
      { server: "github", tools: "get_*, list_*", effect: "allow" },
      { server: "linear", tools: "get_*, search_*", effect: "allow" },
    ],
    tasks: [task("run-a1f0", "Draft the changelog for web v3.18.0", "running", "Read 42 merged pull requests", "3m", "lee@acris.dev", "Desktop app")],
    usage: { runs: "4/h", p95: "2m 10s", errors: "0%", tokens: "60k/h", spend: 1.2, budget: 10 },
    fields: [["Runs on", "Lee's MacBook Pro"], ["Started with", "acris dev ./agents/changelog-writer"], ["Connection", "Outbound tunnel to acris-server"]],
  }),
];

/** The sandboxes the busy minions run in. */
const SANDBOX_PODS: Pod[] = (
  [
    ["sbx-7f2a", "Fix CSV export encoding", "4m", 72, 2810],
    ["sbx-91c0", "Bump OpenTelemetry to 1.42", "52m", 35, 1450],
    ["sbx-44be", "Add pagination to /v2/invoices", "18m", 58, 2230],
    ["sbx-5c13", "Move billing emails to MJML", "26m", 41, 1720],
    ["sbx-a907", "Remove the checkout_v1 flag", "7m", 66, 1980],
    ["sbx-0e6d", "Fix a typo in onboarding copy", "2m", 12, 820],
    ["sbx-c2f8", "Raise test coverage of auth/session", "33m", 77, 3010],
  ] as const
).map(([name, note, age, cpu, mem], i) => ({
  name, note, age, cpu, mem, memLimit: 4096, status: "Running" as const, restarts: 0,
  node: `acris-k8s-sandbox-${["02", "05", "09"][i % 3]}`, zone: `dc1-rack-${"abc"[i % 3]}`,
}));

const DATA: NodeDef[] = [
  {
    id: "gateway", kind: "service", col: "data", name: "mcp-gateway", sub: "gateway.acris.dev/mcp", icon: ShieldCheckIcon, runtime: "typescript", tone: "warn", status: "2 approvals waiting",
    metrics: ["1.4k calls/h", "12 denied", "p95 64 ms"], version: "1.4.0-3e9a1c2", pods: pods("mcp-gateway", "7f6c8d9b2", 3),
    about: "Every MCP tool call passes through here. It checks the caller's token, applies the rules, writes an audit row and adds the vendor's credentials. Agents never hold MCP keys.",
    fields: [["Rules", "gateway.json, 22 rules"], ["Unmatched calls", "Denied"], ["Approval timeout", "5 min"], ["Caller's token", "Dropped before the vendor call"]],
    deploys: [dep("1.4.0-3e9a1c2", "Active", "Send approval requests to Slack", "dkim", "3d"), dep("1.3.2-a07d5e1", "Removed", "Filter tools/list by rule", "omar-h", "9d")],
  },
  {
    id: "models", kind: "service", col: "data", name: "model-gateway", sub: "llm.acris.dev/v1", icon: CpuIcon, runtime: "rust", tone: "warn", status: "1 agent near budget",
    metrics: ["1.2M tok/h", "$142 of $400 today"], main: "$142 of $400 today", quiet: "Limits and audits every model call",
    headline: "Incident responder is near its budget",
    summary: "Incident responder has used 82% of its daily budget. Three requests were blocked in the last hour.",
    version: "0.6.0-c81b4f9", pods: pods("model-gateway", "59c8f7d6b", 2),
    parts: [
      { name: "Auth", short: "Auth", icon: FingerprintIcon, kind: "Step 1", main: "No tokens rejected", quiet: "Checks the agent token and, for a person, the user token from identity" },
      { name: "Policy", short: "Policy", icon: ScaleIcon, kind: "Step 2", main: "1 request blocked this hour", quiet: "14 rules decide which models each agent may use. Local agents cannot use Opus", tone: "red" },
      { name: "Budgets and limits", short: "Limits", icon: GaugeIcon, kind: "Step 3", main: "2 blocked, 1 agent near budget", quiet: "Daily limits per agent, person and team. Live counts are kept in Redis", tone: "red" },
      { name: "Redaction", short: "Redact", icon: EyeOffIcon, kind: "Step 4", main: "5 prompts redacted this hour", quiet: "Keys, tokens and card numbers are removed before a prompt leaves", tone: "warn" },
      { name: "Router", short: "Route", icon: RouteIcon, kind: "Step 5", main: "41 fell back to Sonnet", quiet: "Opus falls back to Sonnet on a 429. Two retries, then the next provider" },
      { name: "Audit log", short: "Audit", icon: ClipboardListIcon, kind: "Step 6", main: "3,114 requests this hour", quiet: "Who asked, the model, the tokens, the cost and the decision. Written to Postgres" },
    ],
    attachments: [
      { icon: "anthropic", label: "anthropic", value: "64% of rate limit", fill: 0.64 },
      { icon: "openai", label: "openai", value: "embeddings, 9%", fill: 0.09 },
    ],
    about: "Every model call passes through here. It checks who is asking, applies the model policy and the spending limits, removes secrets from the prompt, picks a provider and records the request. Agents never hold a provider key.",
    fields: [["Built with", "Rust, axum and tokio"], ["Limits and audit", "Postgres, schema model_gateway"], ["Live counters", "Redis"], ["Daily budget", "$400 across agents"], ["Per-person limit", "$15 a day"]],
    deploys: [dep("0.6.0-c81b4f9", "Active", "Per-person spending limits", "lchen", "6d"), dep("0.5.3-7e10a2d", "Removed", "Redact AWS keys in prompts", "priya-r", "13d")],
  },
];

/** Every MCP server is a vendor's hosted endpoint. The gateway adds the credential, so agents never see it. */
function mcp(id: string, name: string, icon: LucideIcon | string, url: string, credential: string, tools: number, p95: string, extra: Partial<NodeDef> = {}): NodeDef {
  return {
    id, kind: "mcp", col: "vendors", name, sub: url, icon, tone: "ok", status: "Healthy", metrics: [`${tools} tools`, `p95 ${p95}`], remote: true,
    about: `${name} hosts this MCP server. The gateway connects over Streamable HTTP and adds the credential below.`,
    fields: [["Endpoint", url], ["Transport", "Streamable HTTP"], ["Credential", credential], ["Tools", String(tools)]],
    ...extra,
  };
}

const MCP: NodeDef[] = [
  mcp("github", "GitHub", "github", "api.githubcopilot.com/mcp", "GitHub App installation token", 41, "180 ms"),
  mcp("linear", "Linear", "linear", "mcp.linear.app/mcp", "OAuth, one grant per person", 22, "140 ms"),
  mcp("sentry", "Sentry", "sentry", "mcp.sentry.dev/mcp", "Auth token for org acris", 18, "410 ms", {
    tone: "warn", status: "Rate limited", metrics: ["18 tools", "31% errors"], summary: "Sentry is rate limiting. 31% of calls return 429.",
  }),
  mcp("posthog", "PostHog", "posthog", "mcp.posthog.com/mcp", "Personal API key, project acris", 27, "230 ms"),
  mcp("notion", "Notion", "notion", "mcp.notion.com/mcp", "OAuth, Engineering workspace", 12, "260 ms"),
];

/** Hosted services the platform calls but does not run. */
const VENDORS: NodeDef[] = [
  {
    id: "anthropic", kind: "vendor", col: "vendors", name: "Anthropic", sub: "api.anthropic.com", icon: "anthropic", tone: "ok", status: "Healthy", metrics: ["64% of rate limit"],
    about: "Serves the Claude models every agent uses. Only the model gateway holds the API key.",
    fields: [["Endpoint", "api.anthropic.com/v1/messages"], ["Models", "Opus 5.5, Sonnet 5.5, Haiku 5.5"], ["Rate limit used", "64%"], ["Credential", "Workspace key in Secret Manager"]],
  },
  {
    id: "openai", kind: "vendor", col: "vendors", name: "OpenAI", sub: "api.openai.com", icon: "openai", tone: "ok", status: "Healthy", metrics: ["Embeddings"],
    about: "Serves embeddings for support search. Only the model gateway holds the API key.",
    fields: [["Endpoint", "api.openai.com/v1/embeddings"], ["Model", "text-embedding-3-large"], ["Used by", "Support triage"]],
  },
  {
    id: "okta", kind: "vendor", col: "vendors", name: "Okta", sub: "acris.okta.com", icon: "okta", tone: "ok", status: "Healthy", metrics: ["64 people"],
    about: "The identity provider. People sign in to the desktop app and the CLI with Okta, and identity trusts that sign-in when it issues user tokens. Removing a person in Okta ends their access to every agent.",
    fields: [["Domain", "acris.okta.com"], ["Protocol", "OIDC, with PKCE and device flow"], ["Groups synced", "Engineering, Platform, Support"], ["People", "64"]],
  },
];

const NODE_LIST: NodeDef[] = [...ENTRIES, CLOUDFLARE, ...CONTROL, ...AGENTS, ...DATA, ...MCP, ...VENDORS];
const NODES = new Map(NODE_LIST.map((n) => [n.id, n]));
const node = (id: string) => NODES.get(id)!;

const APPROVALS: Approval[] = [
  { id: 3121, agent: "release-manager", user: "lee@acris.dev", server: "github", tool: "create_release", input: '{ "repo": "acris/web", "tag": "v3.18.0", "target": "main" }', waited: "3m 12s", expires: "1m 48s", trace: "77c0e1a4", channel: "#releases" },
  { id: 3124, agent: "incident-responder", user: "maya@acris.dev", server: "sentry", tool: "resolve_issue", input: '{ "issue": "ACRIS-API-2288", "note": "Rolled back payments-api to 4.12.1" }', waited: "40s", expires: "4m 20s", trace: "9b13e7d2", channel: "#incidents" },
];

type Alert = SharedAlert & { tab?: Tab };

const STANDING_ALERTS: Alert[] = [
  { id: "429", tone: "warn", node: "sentry", title: "Sentry is rate limiting", detail: "31% of calls return 429" },
  { id: "budget", tone: "warn", node: "models", title: "Incident responder at 82% of budget", detail: "$20.60 of $25 today" },
];

const allPods = NODE_LIST.flatMap((n) => n.pods ?? []);
const PODS_READY = allPods.filter((p) => p.status === "Running").length;
const shortVersion = (v?: string) => (v ?? "").split("-")[0];

// ─── Live state that the dummy approvals change ─────────────────────────────

type Decisions = Record<number, "approved" | "rejected">;

function liveStatus(n: NodeDef, pending: Approval[]): { tone: Tone; status: string } {
  if (n.id === "gateway") {
    return pending.length ? { tone: "warn", status: `${pending.length} approval${pending.length > 1 ? "s" : ""} waiting` } : { tone: "ok", status: "Healthy" };
  }
  const waiting = pending.some((p) => p.agent === n.id);
  if (n.resumed && !waiting) return { tone: "ok", status: "Healthy" };
  return { tone: n.tone, status: n.status };
}

function summaryOf(n: NodeDef, pending: Approval[]): string {
  if (n.id === "gateway") {
    if (!pending.length) return "No tool calls are waiting. Every call is checked against its rules.";
    return `${pending.length === 1 ? "One tool call is" : `${pending.length} tool calls are`} waiting for your approval.`;
  }
  if (n.resumed && !pending.some((p) => p.agent === n.id)) return `${n.resumed} after your approval.`;
  return n.summary ?? n.about.split(". ")[0].replace(/\.?$/, ".");
}

function liveTask(task: Task, decisions: Decisions): Task {
  const id = Number(task.step.match(/^Approval #(\d+)/)?.[1]);
  const decision = decisions[id];
  if (!decision) return task;
  return decision === "approved"
    ? { ...task, status: "running", step: `Approved by you · #${id}` }
    : { ...task, status: "failed", step: `Rejected by you · #${id}` };
}

// ─── Layout: fixed columns, read left to right like a request ───────────────

type Pt = [number, number];
type Box = { x: number; y: number; w: number; h: number; cy: number };
type EdgeKind = "request" | "token" | "state" | "spans" | "tool" | "model" | "upstream";
type Edge = { id: string; from: string; to: string; kind: EdgeKind; d: string; end?: Pt; start?: Pt };
type ColumnTitle = { x: number; title: string; meta: string };
/** Where a group of nodes runs. The canvas draws it as a labelled region behind them. */
type Zone = { id: string; title: string; meta: string; icon: LucideIcon | string; x: number; y: number; w: number; h: number };
type Scene = { w: number; h: number; boxes: Map<string, Box>; titles: ColumnTitle[]; edges: Edge[]; zones: Zone[] };

const COLS: Record<Col, { x: number; w: number; gap: number; title: string }> = {
  entry: { x: 56, w: 64, gap: 72, title: "Entry points" },
  control: { x: 316, w: 236, gap: 64, title: "Control plane" },
  agents: { x: 704, w: 264, gap: 40, title: "Agents" },
  data: { x: 1120, w: 264, gap: 64, title: "Platform" },
  vendors: { x: 1512, w: 48, gap: 30, title: "Vendors" },
  // Rows below the cluster. They share the x of the column above and have no title.
  local: { x: 704, w: 264, gap: 40, title: "" },
  gcp: { x: 316, w: 236, gap: 24, title: "" },
  gcp2: { x: 704, w: 264, gap: 24, title: "" },
  gcp3: { x: 1120, w: 264, gap: 24, title: "" },
};
/** Cloudflare's upright bar, between the entry points and the cluster. */
const GATE = { x: 236, w: 36 };
const WORLD_W = 1730;
const TOP = 172;

type Shape = "square" | "circle" | "gate" | "agent" | "service" | "capsule" | "store" | "gateway" | "group" | "governance";

/** Each kind of node has its own outline, so the canvas reads at a glance. */
function shapeOf(n: NodeDef): Shape {
  if (n.kind === "entry") return "square";
  if (n.id === "cloudflare") return "gate";
  if (n.kind === "mcp" || n.kind === "vendor") return "circle";
  if (n.kind === "agent") return "agent";
  if (n.id === "models") return "governance";
  if (n.parts) return "group";
  if (n.id === "identity") return "capsule";
  if (["postgres", "secrets", "redis", "cloud-trace", "registry"].includes(n.id)) return "store";
  if (n.id === "gateway") return "gateway";
  return "service";
}

const SHAPE_H: Record<Shape, number> = { square: 64, circle: 48, gate: 0, agent: 108, service: 88, capsule: 52, store: 64, gateway: 96, group: 116, governance: 146 };
const cardHeight = (n: NodeDef) => SHAPE_H[shapeOf(n)];
/** An open group is a header plus one row per part. */
const openHeight = (n: NodeDef) => (shapeOf(n) === "governance" ? 78 + n.parts!.length * 38 : 212);

/** Order inside each column. Each vendor sits level with the service that calls it, so no two links cross. */
const COLUMN_ORDER: Record<Col, string[]> = {
  entry: ENTRIES.map((n) => n.id),
  control: ["slack-service", "identity", "server"],
  agents: AGENTS.filter((a) => !a.local).map((n) => n.id),
  data: ["gateway", "models", "traces"],
  vendors: [...MCP, ...VENDORS].map((n) => n.id),
  local: AGENTS.filter((a) => a.local).map((n) => n.id),
  gcp: ["postgres", "registry"],
  gcp2: ["secrets", "redis"],
  gcp3: ["cloud-trace"],
};
/** The last vendor of each group before the next one. The column leaves extra room after it. */
const GROUP_ENDS = new Set([MCP[MCP.length - 1].id, "openai"]);

function elbow(points: Pt[], radius = 18) {
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const [cx, cy] = points[i + 1];
    const l1 = Math.hypot(bx - ax, by - ay);
    const l2 = Math.hypot(cx - bx, cy - by);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    d += ` L${bx - ((bx - ax) / l1) * r} ${by - ((by - ay) / l1) * r} Q${bx} ${by} ${bx + ((cx - bx) / l2) * r} ${by + ((cy - by) / l2) * r}`;
  }
  const last = points[points.length - 1];
  return `${d} L${last[0]} ${last[1]}`;
}


function layout(open: Set<string>): Scene {
  const boxes = new Map<string, Box>();
  const b = (id: string) => boxes.get(id)!;
  const heightOf = (id: string, closed = false) => (!closed && open.has(id) ? openHeight(node(id)) : cardHeight(node(id)));
  const gapAfter = (col: Col, id: string) => COLS[col].gap + (GROUP_ENDS.has(id) ? 28 : 0);
  const colHeight = (col: Col) => COLUMN_ORDER[col].reduce((sum, id, i, ids) => sum + heightOf(id, true) + (i < ids.length - 1 ? gapAfter(col, id) : 0), 0);
  const place = (col: Col, top: number, closed = false) => {
    let y = top;
    for (const id of COLUMN_ORDER[col]) {
      const h = heightOf(id, closed);
      // Links attach level with the closed card, so they stay put when a group opens.
      boxes.set(id, { x: COLS[col].x, y, w: COLS[col].w, h, cy: y + cardHeight(node(id)) / 2 });
      y += h + gapAfter(col, id);
    }
  };

  // Columns centre on one line while everything is closed. Opening a group pushes the cards below it down.
  const middle: Col[] = ["control", "agents", "data", "vendors"];
  const tallest = Math.max(...middle.map(colHeight));
  const topOfCol = (col: Col) => TOP + (tallest - colHeight(col)) / 2;
  place("control", topOfCol("control"), true);
  const serverRest = b("server").cy;
  for (const col of middle) place(col, topOfCol(col));
  place("entry", Math.max(TOP, serverRest - colHeight("entry") / 2));
  // The bar spans the rows of the public entry points, so each of their links reaches it in a straight line.
  const publicIds = ENTRIES.filter((e) => PUBLIC_ENTRIES.has(e.id)).map((e) => e.id);
  const gateTop = b(publicIds[0]).y - 10;
  const lastPublic = b(publicIds[publicIds.length - 1]);
  const gateBottom = lastPublic.y + lastPublic.h + 10;
  boxes.set("cloudflare", { ...GATE, y: gateTop, h: gateBottom - gateTop, cy: (gateTop + gateBottom) / 2 });

  // Zones. The cluster wraps the three middle columns. The laptop sits under the agents, and Google Cloud spans the row below it.
  const ZONE_PAD = 24;
  const ZONE_HEAD = 42;
  const bottomOf = (ids: string[]) => Math.max(...ids.map((id) => b(id).y + b(id).h));
  const topOf = (ids: string[]) => Math.min(...ids.map((id) => b(id).y));
  const inCluster = [...COLUMN_ORDER.control, ...COLUMN_ORDER.agents, ...COLUMN_ORDER.data];
  const clusterTop = topOf(inCluster) - ZONE_HEAD;
  const clusterBottom = bottomOf(inCluster) + ZONE_PAD;
  const localTop = clusterBottom + 28;
  place("local", localTop + ZONE_HEAD);
  const localBottom = bottomOf(COLUMN_ORDER.local) + ZONE_PAD;
  const gcpTop = localBottom + 48;
  const gcpCols: Col[] = ["gcp", "gcp2", "gcp3"];
  const gcpTallest = Math.max(...gcpCols.map(colHeight));
  for (const col of gcpCols) place(col, gcpTop + ZONE_HEAD + (gcpTallest - colHeight(col)) / 2);
  const gcpIds = gcpCols.flatMap((col) => COLUMN_ORDER[col]);
  const around = (col: Col) => ({ x: COLS[col].x - ZONE_PAD, w: COLS[col].w + ZONE_PAD * 2 });
  const vendorIds = COLUMN_ORDER.vendors;
  const zones: Zone[] = [
    { id: "k8s", title: "Kubernetes", meta: "acris-k8s, on-prem, 9 nodes", icon: "kubernetes", x: COLS.control.x - ZONE_PAD, y: clusterTop, w: COLS.data.x + COLS.data.w - COLS.control.x + ZONE_PAD * 2, h: clusterBottom - clusterTop },
    { id: "local", title: "Local", meta: "Lee's MacBook", icon: LaptopIcon, ...around("local"), y: localTop, h: localBottom - localTop },
    { id: "gcp", title: "Google Cloud", meta: "acris-prod, europe-west1", icon: "googlecloud", x: COLS.gcp.x - ZONE_PAD, w: COLS.gcp3.x + COLS.gcp3.w - COLS.gcp.x + ZONE_PAD * 2, y: gcpTop, h: bottomOf(gcpIds) + ZONE_PAD - gcpTop },
    { id: "saas", title: "SaaS", meta: "hosted by vendors", icon: GlobeIcon, x: COLS.vendors.x - ZONE_PAD, w: WORLD_W - 12 - COLS.vendors.x + ZONE_PAD, y: topOf(vendorIds) - ZONE_HEAD, h: bottomOf(vendorIds) + ZONE_PAD - topOf(vendorIds) + ZONE_HEAD },
  ];

  const meta: Partial<Record<Col, string>> = { entry: `${ENTRIES.length}`, control: "acris-server", agents: `${AGENTS.length}` };
  const titles = (Object.keys(COLS) as Col[]).filter((col) => COLS[col].title).map((col) => ({ x: COLS[col].x, title: COLS[col].title, meta: meta[col] ?? "" }));

  const edges: Edge[] = [];
  const L = (box: Box, dy = 0): Pt => [box.x, box.cy + dy];
  const R = (box: Box, dy = 0): Pt => [box.x + box.w, box.cy + dy];
  const add = (id: string, from: string, to: string, kind: EdgeKind, d: string, end?: Pt, start?: Pt) => edges.push({ id, from, to, kind, d, end, start });
  const link = (id: string, from: string, to: string, kind: EdgeKind, s: Pt, e: Pt) => add(id, from, to, kind, curve(s, e), e);
  const server = b("server");
  const slack = b("slack-service");
  const identity = b("identity");
  const gw = b("gateway");
  const models = b("models");
  const traces = b("traces");

  const gate = b("cloudflare");
  for (const e of ENTRIES) {
    const box = b(e.id);
    if (e.id === "slack") add("in:slack", "slack", "slack-service", "request", curve(R(box), L(slack)), L(slack), R(box));
    else if (PUBLIC_ENTRIES.has(e.id)) link(`in:${e.id}`, e.id, "cloudflare", "request", R(box), [gate.x, box.cy]);
    // Schedules run inside the cluster. Their link passes under the bar, between it and the cluster.
    else add(`in:${e.id}`, e.id, "server", "request", elbow([R(box), [gate.x + gate.w + 12, box.cy], [gate.x + gate.w + 12, server.cy], L(server)]), L(server));
  }
  const tunnelY = Math.min(gate.y + gate.h - 24, Math.max(gate.y + 24, server.cy));
  link("tunnel", "cloudflare", "server", "request", [gate.x + gate.w, tunnelY], L(server));
  // Every deploy starts with an image push. The link runs down the left margin to the registry.
  const act = b("actions");
  const reg = b("registry");
  add("push", "actions", "registry", "state", elbow([L(act), [act.x - 26, act.cy], [act.x - 26, reg.cy], L(reg)]));
  for (const a of AGENTS) {
    const box = b(a.id);
    link(`run:${a.id}`, "server", a.id, "request", R(server), L(box, 8));
    if (a.triggers?.includes("slack")) link(`srun:${a.id}`, "slack-service", a.id, "request", R(slack), L(box, -14));
    link(`tool:${a.id}`, a.id, "gateway", "tool", R(box), L(gw));
    // Model calls and spans come from every agent. They stay hidden until an agent or their target is in focus.
    link(`model:${a.id}`, a.id, "models", "model", R(box, -18), L(models));
    link(`spans:${a.id}`, a.id, "traces", "spans", R(box, 30), L(traces));
  }
  for (const s of MCP) link(`up:${s.id}`, "gateway", s.id, "upstream", R(gw), L(b(s.id)));
  for (const id of ["anthropic", "openai"]) link(`up:${id}`, "models", id, "upstream", R(models), L(b(id)));

  const mid = server.x + server.w / 2;
  add("mint", "slack-service", "identity", "token", `M${mid} ${slack.y + slack.h} L${mid} ${identity.y}`);
  add("issue", "server", "identity", "token", `M${mid} ${server.y} L${mid} ${identity.y + identity.h}`);
  add("state", "server", "postgres", "state", `M${mid} ${server.y + server.h} L${mid} ${b("postgres").y}`);
  const tx = traces.x + traces.w / 2;
  add("export", "traces", "cloud-trace", "state", `M${tx} ${traces.y + traces.h} L${tx} ${b("cloud-trace").y}`);
  // Limits and the audit log live in Postgres. The link runs down the right gutter and under the laptop.
  const pg = b("postgres");
  const gutter = COLS.data.x + COLS.data.w + 16;
  const lane = gcpTop - 22;
  const px = pg.x + pg.w * 0.72;
  const leave = models.y + models.h - 24;
  add("audit", "models", "postgres", "state", elbow([[models.x + models.w, leave], [gutter, leave], [gutter, lane], [px, lane], [px, pg.y]]));
  // Both gateways read vendor keys at start, and the model gateway counts spend in Redis. These links cross the laptop zone, so they wait for focus.
  for (const id of ["gateway", "models"]) link(`secret:${id}`, id, "secrets", "state", L(b(id), 24), R(b("secrets")));
  link("cache", "models", "redis", "state", L(models, 40), R(b("redis")));
  link("oidc", "identity", "okta", "token", R(identity), L(b("okta")));

  // Identity to gateway goes over the top, so it never crosses the agents.
  const top = clusterTop + 20;
  const out = COLS.control.x + COLS.control.w + 28;
  const gx = gw.x + gw.w / 2;
  add("verify", "identity", "gateway", "token", elbow([R(identity), [out, identity.cy], [out, top], [gx, top], [gx, gw.y]]));

  const h = Math.max(...zones.map((z) => z.y + z.h)) + 110;
  return { w: WORLD_W, h, boxes, titles, edges, zones };
}

// These links cross other cards or links, so they show only while something they touch is in focus.
const isQuiet = (edgeId: string) => edgeId.startsWith("spans:") || edgeId.startsWith("secret:") || edgeId === "verify" || edgeId === "cache" || edgeId === "oidc";

type Focus = { nodes: Set<string>; edges: Set<string> } | null;

function focusOf(scene: Scene, id: string): Focus {
  const nodes = new Set([id]);
  const edges = new Set<string>();
  const lit = (edgeId: string) => {
    const e = scene.edges.find((x) => x.id === edgeId);
    if (!e) return;
    edges.add(e.id);
    nodes.add(e.from).add(e.to);
  };
  const n = node(id);
  if (n.kind === "agent") {
    for (const prefix of ["run", "srun", "tool", "model", "spans"]) lit(`${prefix}:${id}`);
    n.triggers?.forEach((t) => entryHops(t).forEach((h) => lit(h.edge)));
    new Set(n.access?.filter((a) => a.effect !== "deny").map((a) => a.server)).forEach((s) => lit(`up:${s}`));
  } else if (n.kind === "entry") {
    entryHops(id).forEach((h) => lit(h.edge));
    AGENTS.filter((a) => a.triggers?.includes(id)).forEach((a) => lit(`${id === "slack" ? "srun" : "run"}:${a.id}`));
  } else if (n.kind === "mcp") {
    lit(`up:${id}`);
    AGENTS.filter((a) => a.access?.some((x) => x.server === id && x.effect !== "deny")).forEach((a) => lit(`tool:${a.id}`));
  } else {
    scene.edges.filter((e) => e.from === id || e.to === id).forEach((e) => lit(e.id));
  }
  return { nodes, edges };
}

// ─── Simulated traffic ──────────────────────────────────────────────────────

type FeedEvent = { id: number; time: number; tone: Tone; actor: string; action: string; result: string; detail: string; node: string };
type FeedInput = Omit<FeedEvent, "id" | "time">;
type Hop = { edge: string; reverse?: boolean };
const entryHops = (id: string): Hop[] => (PUBLIC_ENTRIES.has(id) ? [{ edge: `in:${id}` }, { edge: "tunnel" }] : [{ edge: `in:${id}` }]);
/** A trip runs in the request direction only. Replies ride the same connection, so they are not drawn. */
type Trip = { hops: Hop[]; tone: Tone; weight: number; end?: Tone; size?: number; event?: () => FeedInput };

function createFeed() {
  const events: FeedEvent[] = [];
  const listeners = new Set<() => void>();
  let nextId = 0;
  return {
    events,
    emit(input: FeedInput) {
      events.unshift({ ...input, id: nextId++, time: Date.now() });
      events.length = Math.min(events.length, 200);
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}
type Feed = ReturnType<typeof createFeed>;

function useFeed(feed: Feed, limit: number, filter?: (e: FeedEvent) => boolean) {
  const [, bump] = useState(0);
  useEffect(() => feed.subscribe(() => bump((v) => v + 1)), [feed]);
  return (filter ? feed.events.filter(filter) : feed.events).slice(0, limit);
}

const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
const randInt = (min: number, max: number) => Math.floor(min + Math.random() * (max - min + 1));
const hex = (n: number) => Array.from({ length: n }, () => "0123456789abcdef"[randInt(0, 15)]).join("");

const TOOL_SAMPLES: Record<string, string[]> = {
  github: ["get_pull_request_files", "search_code", "get_commit", "create_review", "list_workflow_runs"],
  linear: ["get_issue", "search_issues", "update_issue", "create_comment"],
  sentry: ["get_issue_details", "search_events", "list_issues"],
  posthog: ["query_trends", "query_funnel", "get_insight"],
  notion: ["search", "get_page", "create_page"],
};
const DENIED_TOOL: Record<string, string> = { github: "merge_pull_request" };

const RUN_SOURCE: Record<string, string[]> = {
  desktop: ["chat from lee@acris.dev", "chat from priya@acris.dev", "chat from jon@acris.dev"],
  slack: ["@acris in #incidents from maya@acris.dev", "DM from jon@acris.dev", "@acris in #eng-help from omar@acris.dev"],
  webhooks: ["pull_request.opened acris/web#4817", "Sentry alert ACRIS-API-2293 fired", "Linear LIN-8831 labeled agent"],
  schedules: ["cron 0 2 * * *", "cron */30 * * * *"],
};

const actorOf = (a: NodeDef) => {
  const people = (a.tasks ?? []).map((t) => t.actor).filter((x) => x !== "agent");
  return Math.random() < 0.35 || !people.length ? "as agent" : `for ${pick(people)}`;
};

function buildTrips(): Trip[] {
  const trips: Trip[] = [];
  for (const a of AGENTS) {
    const busy = a.tone === "muted" ? 0.05 : Math.min(4, (a.tasks ?? []).filter((t) => t.status === "running").length) + 0.6;
    for (const t of a.triggers ?? []) {
      trips.push({
        hops: [...entryHops(t), { edge: `${t === "slack" ? "srun" : "run"}:${a.id}` }], tone: "fg", weight: busy * 0.3,
        event: () => ({ tone: "fg", actor: t, action: `${a.name} run`, result: "started", detail: pick(RUN_SOURCE[t]), node: a.id }),
      });
    }
    for (const acc of a.access ?? []) {
      const s = node(acc.server);
      if (acc.effect === "deny") {
        trips.push({
          hops: [{ edge: `tool:${a.id}` }], tone: "fg", end: "red", weight: busy * 0.05,
          event: () => ({ tone: "red", actor: a.id, action: `${s.name}.${DENIED_TOOL[acc.server] ?? "delete"}`, result: "denied", detail: "a deny rule matches", node: "gateway" }),
        });
      } else if (acc.effect === "allow") {
        const limited = acc.server === "sentry";
        trips.push({
          hops: [{ edge: `tool:${a.id}` }, { edge: `up:${acc.server}` }], tone: "fg", weight: busy * (limited ? 0.25 : 0.5),
          end: limited ? "warn" : undefined,
          event: () => ({
            tone: limited ? "warn" : "ok", actor: a.id, action: `${s.name}.${pick(TOOL_SAMPLES[acc.server])}`,
            result: limited ? "429" : "allowed", detail: `${actorOf(a)}, trace ${hex(8)}`, node: acc.server,
          }),
        });
      }
    }
    trips.push({
      hops: [{ edge: `model:${a.id}` }, { edge: "up:anthropic" }], tone: "fg", weight: busy * 0.6,
      event: () => ({ tone: "ice", actor: a.id, action: a.model ?? "", result: `${randInt(2, 40)}.${randInt(0, 9)}k in`, detail: `${randInt(120, 1900)} out, ${randInt(1, 9)}.${randInt(0, 9)} s`, node: "models" }),
    });
    trips.push({ hops: [{ edge: `spans:${a.id}` }], tone: "muted", weight: busy * 0.4, size: 1.4 });
    if (a.id === "support-triage") trips.push({ hops: [{ edge: `model:${a.id}` }, { edge: "up:openai" }], tone: "fg", weight: busy * 0.2 });
    // Slack is the one two-way link: the Slack service posts each reply back to the thread.
    if (a.triggers?.includes("slack")) {
      trips.push({
        hops: [{ edge: "in:slack", reverse: true }], tone: "fg", weight: busy * 0.15,
        event: () => ({ tone: "fg", actor: a.id, action: "reply in Slack thread", result: "posted", detail: pick(RUN_SOURCE.slack), node: "slack" }),
      });
    }
    // A run takes turns: the model answers and asks for a tool, the tool result goes back to the model.
    const loopTool = a.access?.find((x) => x.effect === "allow")?.server;
    if (loopTool) {
      const model: Hop[] = [{ edge: `model:${a.id}` }, { edge: "up:anthropic" }];
      trips.push({ hops: [...model, { edge: `tool:${a.id}` }, { edge: `up:${loopTool}` }, ...model], tone: "fg", weight: busy * 0.2 });
    }
  }
  trips.push(
    {
      hops: entryHops("cli"), tone: "fg", weight: 0.15,
      event: () => ({ tone: "fg", actor: "acris CLI", action: pick(["GET /api/agents", "GET /api/traces", "GET /api/agents/pr-reviewer/logs"]), result: "200", detail: "lchen@acris.dev", node: "server" }),
    },
    {
      hops: [{ edge: "issue" }], tone: "fg", weight: 0.3,
      event: () => ({ tone: "fg", actor: "identity", action: "user token", result: "issued", detail: `sub ${pick(["maya", "jon", "lee"])}@acris.dev, act ${pick(["incident-responder", "support-triage", "release-manager"])}, 5 min`, node: "identity" }),
    },
    {
      hops: [{ edge: "mint" }], tone: "fg", weight: 0.3,
      event: () => ({ tone: "fg", actor: "identity", action: "user token for a Slack user", result: "issued", detail: `sub ${pick(["maya", "jon", "omar"])}@acris.dev, 5 min`, node: "identity" }),
    },
    { hops: [{ edge: "verify" }], tone: "muted", weight: 0.35, size: 1.6 },
    { hops: [{ edge: "export" }], tone: "muted", weight: 0.4, size: 1.6 },
    {
      hops: entryHops("actions"), tone: "fg", weight: 0.08,
      event: () => ({ tone: "fg", actor: "GitHub Actions", action: `deploy ${pick(["pr-reviewer", "support-triage", "minions"])}`, result: "202", detail: "image from Artifact Registry", node: "server" }),
    },
    { hops: [{ edge: "push" }], tone: "muted", weight: 0.08, size: 1.6 },
    { hops: [{ edge: "audit" }], tone: "muted", weight: 0.35, size: 1.6 },
    {
      hops: [{ edge: "model:minions" }], tone: "fg", end: "red", weight: 0.1,
      event: () => ({ tone: "red", actor: "minions", action: "claude-opus-5-5", result: "blocked", detail: "priya@acris.dev is over the $15 daily limit", node: "models" }),
    },
    {
      hops: [{ edge: "model:support-triage" }, { edge: "up:anthropic" }], tone: "fg", end: "warn", weight: 0.1,
      event: () => ({ tone: "warn", actor: "support-triage", action: "prompt", result: "redacted", detail: "an AWS access key was removed", node: "models" }),
    },
    { hops: [{ edge: "state" }], tone: "muted", weight: 0.3, size: 1.6 },
  );
  return trips.filter((t) => t.weight > 0);
}

const TRIPS = buildTrips();



type Draw = (trip: Trip) => void;

// A packet is a soft halo, a bright head and a short tail.
const TRAIL = [
  { scale: 3.2, opacity: 0.14, back: 0 },
  { scale: 1, opacity: 1, back: 0 },
  { scale: 0.7, opacity: 0.3, back: 6 },
];

/** Picks a trip a few times a second and logs it. The canvas draws it when it is open. */
function useTraffic(feed: Feed, drawRef: RefObject<Draw | null>) {
  useEffect(() => {
    const total = TRIPS.reduce((s, t) => s + t.weight, 0);
    const fire = () => {
      if (document.hidden) return;
      let roll = Math.random() * total;
      const trip = TRIPS.find((t) => (roll -= t.weight) <= 0) ?? TRIPS[0];
      drawRef.current?.(trip);
      const event = trip.event?.();
      if (event) feed.emit(event);
    };
    let timer = 0;
    const start = window.setTimeout(() => (timer = window.setInterval(fire, 320)), 900);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(timer);
    };
  }, [feed, drawRef]);
}

function usePackets(layerRef: RefObject<SVGGElement | null>, pathRefs: RefObject<Map<string, SVGPathElement>>, focusRef: RefObject<Focus>, drawRef: RefObject<Draw | null>) {
  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const NS = "http://www.w3.org/2000/svg";
    type Packet = { g: SVGGElement; dots: SVGCircleElement[]; path: SVGPathElement; len: number; t0: number; dur: number; reverse: boolean; edge: string; done: () => void };
    type Ping = { el: SVGCircleElement; t0: number; r1: number; edge: string };
    const packets: Packet[] = [];
    const pings: Ping[] = [];
    const visibility = (edge: string) => {
      const focus = focusRef.current;
      if (focus?.edges.has(edge)) return 1;
      if (isQuiet(edge)) return 0;
      return focus ? 0.08 : 1;
    };

    const launch = (hop: Hop, color: string, size: number, done: () => void) => {
      const path = pathRefs.current.get(hop.edge);
      if (!path || packets.length > 60) return;
      const g = document.createElementNS(NS, "g");
      const dots = TRAIL.map(({ scale, opacity }) => {
        const c = document.createElementNS(NS, "circle");
        c.setAttribute("r", String(size * scale));
        c.setAttribute("fill", color);
        c.setAttribute("opacity", String(opacity));
        g.appendChild(c);
        return c;
      });
      layer.appendChild(g);
      const len = path.getTotalLength();
      packets.push({ g, dots, path, len, t0: performance.now(), dur: 500 + len * 1.6, reverse: !!hop.reverse, edge: hop.edge, done });
    };

    const ping = (edge: string, atEnd: boolean, color: string, big: boolean) => {
      const path = pathRefs.current.get(edge);
      if (!path) return;
      const at = path.getPointAtLength(atEnd ? path.getTotalLength() : 0);
      const el = document.createElementNS(NS, "circle");
      el.setAttribute("cx", String(at.x));
      el.setAttribute("cy", String(at.y));
      el.setAttribute("fill", "none");
      el.setAttribute("stroke", color);
      el.setAttribute("stroke-width", big ? "1.5" : "1");
      layer.appendChild(el);
      pings.push({ el, t0: performance.now(), r1: big ? 16 : 9, edge });
    };

    drawRef.current = (trip) => {
      const color = TONE_COLOR[trip.tone];
      const size = trip.size ?? 2.2;
      const step = (i: number) => {
        const hop = trip.hops[i];
        launch(hop, color, size, () => {
          if (i < trip.hops.length - 1) return step(i + 1);
          const endColor = trip.end ? TONE_COLOR[trip.end] : color;
          ping(hop.edge, !hop.reverse, endColor, !!trip.end);
        });
      };
      step(0);
    };

    let raf = 0;
    const frame = (now: number) => {
      for (let i = packets.length - 1; i >= 0; i--) {
        const p = packets[i];
        const t = (now - p.t0) / p.dur;
        if (t >= 1) {
          p.g.remove();
          packets.splice(i, 1);
          p.done();
          continue;
        }
        const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        const head = eased * p.len;
        p.dots.forEach((dot, k) => {
          const along = Math.max(0, Math.min(p.len, p.reverse ? p.len - head + TRAIL[k].back : head - TRAIL[k].back));
          const at = p.path.getPointAtLength(along);
          dot.setAttribute("cx", String(at.x));
          dot.setAttribute("cy", String(at.y));
        });
        p.g.setAttribute("opacity", String(visibility(p.edge)));
      }
      for (let i = pings.length - 1; i >= 0; i--) {
        const p = pings[i];
        const t = (now - p.t0) / 800;
        if (t >= 1) {
          p.el.remove();
          pings.splice(i, 1);
          continue;
        }
        p.el.setAttribute("r", String(3 + t * p.r1));
        p.el.setAttribute("opacity", String((1 - t) * 0.8 * visibility(p.edge)));
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      drawRef.current = null;
      layer.replaceChildren();
    };
  }, [layerRef, pathRefs, focusRef, drawRef]);
}

// ─── Page ───────────────────────────────────────────────────────────────────

type Selection = { id: string; tab: Tab } | null;
type Select = (id: string | null, tab?: Tab) => void;
type Decide = (a: Approval, d: "approved" | "rejected") => void;

const PANEL_W = 384;

export function DemoCommandCenter({ mode, onMode, onLive }: { mode: Mode; onMode: (m: Mode) => void; onLive: () => void }) {
  const [feed] = useState(createFeed);
  const [selected, setSelected] = useState<Selection>(null);
  const [decisions, setDecisions] = useState<Decisions>({});
  const [rollbacks, setRollbacks] = useState<Set<string>>(() => new Set());
  const drawRef = useRef<Draw | null>(null);
  useTraffic(feed, drawRef);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const pending = APPROVALS.filter((a) => !decisions[a.id]);
  const select: Select = (id, tab = "overview") => setSelected(id ? { id, tab } : null);

  const decide: Decide = (approval, decision) => {
    setDecisions((d) => ({ ...d, [approval.id]: decision }));
    const ok = decision === "approved";
    feed.emit({ tone: ok ? "ok" : "red", actor: "you", action: `${approval.server}.${approval.tool}`, result: decision, detail: `#${approval.id}, ${node(approval.agent).name} for ${approval.user}`, node: "gateway" });
    if (ok) drawRef.current?.({ hops: [{ edge: `up:${approval.server}` }], tone: "ok", weight: 0 });
  };

  const rollBack = (n: NodeDef) => {
    const target = n.deploys?.find((d) => d.status === "Removed");
    if (!target) return;
    setRollbacks((r) => new Set(r).add(n.id));
    feed.emit({ tone: "fg", actor: "you", action: `roll back ${n.name}`, result: "started", detail: `to ${shortVersion(target.version)}`, node: n.id });
  };

  const alerts: Alert[] = [
    ...STANDING_ALERTS.filter((a) => a.tone === "red"),
    ...pending.map((p): Alert => ({ id: `ap-${p.id}`, tone: "warn", node: p.agent, title: `Approve ${p.server}.${p.tool}`, detail: `${node(p.agent).name} for ${p.user}` })),
    ...STANDING_ALERTS.filter((a) => a.tone !== "red"),
  ];
  const selectedNode = selected ? node(selected.id) : null;
  const shared = { pending, decisions, selectedId: selected?.id ?? null, onSelect: select, panelOpen: !!selectedNode };

  return (
    <div className="cc-root relative h-full w-full overflow-hidden" style={{ fontFamily: SANS }}>
      <style>{CSS}</style>
      <div className="cc-ambient pointer-events-none absolute inset-0" data-mode={mode} />
      <div className="absolute inset-0">
        {mode === "canvas" ? (
          <CanvasView {...shared} drawRef={drawRef} />
        ) : (
          <BoardView {...shared} alerts={alerts} onDecide={decide} onShowCanvas={() => onMode("canvas")} />
        )}
      </div>
      <TopBar pending={pending.length} alerts={alerts} onOpen={(a) => select(a.node, a.tab)} onLive={onLive} />
      <AnimatePresence>
        {selectedNode && selected && (
          <Panel
            key={selectedNode.id}
            node={selectedNode}
            tab={selected.tab}
            onTab={(tab) => setSelected({ id: selectedNode.id, tab })}
            pending={pending}
            decisions={decisions}
            onDecide={decide}
            feed={feed}
            onSelect={(id) => select(id)}
            onClose={() => select(null)}
            rolledBack={rollbacks.has(selectedNode.id)}
            onRollBack={() => rollBack(selectedNode)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Shared chrome ──────────────────────────────────────────────────────────

const modelName = (m?: string) => (m ?? "").replace("claude-", "").replace(/-(\d+)-(\d+)$/, " $1.$2");
const SPEND = AGENTS.reduce((s, a) => s + (a.usage?.spend ?? 0), 0);
const BUDGET = 400;

function TopBar({
  pending,
  alerts,
  onOpen,
  onLive,
}: {
  pending: number;
  alerts: Alert[];
  onOpen: (a: Alert) => void;
  onLive: () => void;
}) {
  const down = allPods.length - PODS_READY;
  return (
    <div className="drag absolute inset-x-0 top-0 z-30 flex h-16 items-center gap-2 px-4">
      <div className="no-drag cc-float flex h-10 items-center gap-2.5 pl-1.5 pr-4 text-[13px]">
        <span className="cc-mark">a</span>
        <span className="cc-muted">acris</span>
        <span className="cc-faint">/</span>
        <span className="font-medium">production</span>
      </div>
      <DemoSwitch on onToggle={onLive} />
      <div className="ml-auto flex items-center gap-2">
        <div className="no-drag cc-float flex h-10 items-center gap-4 px-4 text-[12.5px]">
          <Stat value={`${PODS_READY}/${allPods.length}`} label="pods" tone={down ? "red" : undefined} />
          <Stat value={String(pending)} label={pending === 1 ? "approval" : "approvals"} tone={pending ? "warn" : undefined} />
          <Stat value={`$${SPEND.toFixed(0)}`} label="today" />
        </div>
        <AttentionMenu alerts={alerts} onOpen={onOpen} />
      </div>
    </div>
  );
}





// ─── Canvas view ────────────────────────────────────────────────────────────

type ViewProps = { pending: Approval[]; decisions: Decisions; selectedId: string | null; onSelect: Select; panelOpen: boolean };

function CanvasView({ pending, decisions, selectedId, onSelect, panelOpen, drawRef }: ViewProps & { drawRef: RefObject<Draw | null> }) {
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
  const scene = useMemo(() => layout(openIds), [openIds]);
  const toggle = (id: string) =>
    setOpenIds((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const [hover, setHover] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [fit, setFit] = useState(1);
  const scrollRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<SVGGElement>(null);
  const pathRefs = useRef(new Map<string, SVGPathElement>());
  const focusRef = useRef<Focus>(null);

  const focusId = hover ?? selectedId;
  const focus = useMemo(() => (focusId ? focusOf(scene, focusId) : null), [scene, focusId]);
  useEffect(() => {
    focusRef.current = focus;
  }, [focus]);
  usePackets(layerRef, pathRefs, focusRef, drawRef);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setFit(Math.min(1, Math.max(0.55, (el.clientWidth - 24) / scene.w))));
    observer.observe(el);
    return () => observer.disconnect();
  }, [scene.w]);

  const z = zoom ?? fit;
  const right = panelOpen ? PANEL_W + 32 : 16;

  return (
    <>
      <div ref={scrollRef} className="cc-dots cc-scroll absolute inset-0 overflow-auto" onClick={() => onSelect(null)}>
        <div className="relative mx-auto" style={{ width: scene.w * z, height: scene.h * z }}>
          <div className="absolute left-0 top-0 origin-top-left" style={{ width: scene.w, height: scene.h, transform: `scale(${z})` }}>
            {scene.zones.map((z) => (
              <div key={z.id} className="cc-zone absolute" style={{ left: z.x, top: z.y, width: z.w, height: z.h }}>
                <div className="cc-zone-label">
                  <Icon icon={z.icon} size={14} />
                  <span>{z.title}</span>
                  <span className="cc-faint">{z.meta}</span>
                </div>
              </div>
            ))}
            {scene.titles.map((t) => (
              <div key={t.title} className="cc-col-title absolute" style={{ left: t.x, top: TOP - 74 }}>
                {t.title} <span className="cc-faint">{t.meta}</span>
              </div>
            ))}
            <svg width={scene.w} height={scene.h} className="pointer-events-none absolute inset-0 overflow-visible">
              <EdgesLayer scene={scene} focus={focus} pathRefs={pathRefs} />
              <g ref={layerRef} />
            </svg>
            {NODE_LIST.map((n) => (
              <NodeView
                key={n.id}
                node={n}
                box={scene.boxes.get(n.id)!}
                dim={!!focus && !focus.nodes.has(n.id)}
                selected={selectedId === n.id}
                pending={pending}
                decisions={decisions}
                onHover={setHover}
                onSelect={onSelect}
                open={openIds.has(n.id)}
                onToggle={() => toggle(n.id)}
              />
            ))}
          </div>
        </div>
      </div>
      <ZoomControls zoom={z} right={right} onZoom={(v) => setZoom(v === null ? null : Math.min(1.4, Math.max(0.4, v)))} />
    </>
  );
}

const EDGE_DASH: Partial<Record<EdgeKind, string>> = { token: "2 5", state: "4 4", spans: "1 4", model: "1 4" };

function EdgesLayer({ scene, focus, pathRefs }: { scene: Scene; focus: Focus; pathRefs: RefObject<Map<string, SVGPathElement>> }) {
  return (
    <g fill="none" strokeLinecap="round">
      {scene.edges.map((e) => {
        const lit = !!focus?.edges.has(e.id);
        const opacity = lit ? 1 : isQuiet(e.id) ? 0 : focus ? 0.25 : 1;
        const stroke = lit ? "var(--cc-edge-lit)" : e.kind === "token" || e.kind === "state" ? "var(--cc-edge-token)" : "var(--cc-edge)";
        return (
          <g key={e.id} className="cc-fade" opacity={opacity}>
            <path
              ref={(el) => {
                if (el) pathRefs.current.set(e.id, el);
                else pathRefs.current.delete(e.id);
              }}
              d={e.d}
              stroke={stroke}
              strokeWidth={lit ? 1.3 : 1}
              strokeDasharray={EDGE_DASH[e.kind]}
            />
            {[e.start, !EDGE_DASH[e.kind] && e.end].map(
              (pt, i) => pt && <circle key={i} cx={pt[0]} cy={pt[1]} r={2.5} fill="var(--cc-ground)" stroke={lit ? "var(--cc-edge-lit)" : "var(--cc-handle)"} />,
            )}
          </g>
        );
      })}
    </g>
  );
}

function NodeView({
  node: n,
  box,
  dim,
  selected,
  pending,
  decisions,
  onHover,
  onSelect,
  open,
  onToggle,
}: {
  node: NodeDef;
  box: Box;
  dim: boolean;
  selected: boolean;
  pending: Approval[];
  decisions: Decisions;
  onHover: (id: string | null) => void;
  onSelect: Select;
  open: boolean;
  onToggle: () => void;
}) {
  const live = liveStatus(n, pending);
  const shape = shapeOf(n);
  const alert = isAlert(live.tone);
  const wrap = {
    className: "cc-node absolute",
    style: { left: box.x, top: box.y, width: box.w, height: box.h, opacity: dim ? 0.3 : 1 },
    onMouseEnter: () => onHover(n.id),
    onMouseLeave: () => onHover(null),
    onClick: (e: ReactMouseEvent) => {
      e.stopPropagation();
      onSelect(n.id);
    },
  };
  const card = { className: `cc-card cc-${shape}`, "data-selected": selected ? "" : undefined };

  if (shape === "gate") {
    return (
      <div {...wrap}>
        <div {...card}>
          <Icon icon={n.icon} size={18} />
          <span className="cc-gate-text">{n.name}</span>
        </div>
      </div>
    );
  }

  if (shape === "square" || shape === "circle") {
    const caption = n.kind === "entry" ? n.sub : alert ? live.status : n.metrics?.[0];
    const color = alert ? TONE_COLOR[live.tone] : undefined;
    return (
      <div {...wrap}>
        {shape === "square" && (
          <div className="cc-label">
            <span>{n.name}</span>
          </div>
        )}
        <div {...card}>
          <Icon icon={n.icon} size={shape === "circle" ? 20 : 24} />
          {alert && <i className="cc-glow-dot cc-corner" style={{ "--tone": TONE_COLOR[live.tone] } as CSSProperties} />}
        </div>
        {shape === "square" ? (
          <div className="cc-caption" style={{ top: box.h + 8, color }}>
            {caption}
          </div>
        ) : (
          // Vendors stack tightly, so their name and caption sit beside the circle.
          <div className="cc-side">
            <div>{n.name}</div>
            <div style={{ color }}>{caption}</div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div {...wrap}>
      <div {...card}>
        {shape === "agent" && <AgentBody n={n} pending={pending} decisions={decisions} />}
        {shape === "service" && <ServiceBody n={n} pending={pending} />}
        {shape === "capsule" && <CapsuleBody n={n} />}
        {shape === "store" && <StoreBody n={n} />}
        {shape === "group" && <GroupBody n={n} open={open} onToggle={onToggle} />}
        {shape === "gateway" && <GatewayBody n={n} pending={pending} />}
        {shape === "governance" && <GovernanceBody n={n} pending={pending} open={open} onToggle={onToggle} />}
      </div>
    </div>
  );
}

/** Icon, name and the language it is built with. Every service shape starts with it. */
function CardHead({ n, tone, compact, children }: { n: NodeDef; tone?: Tone; compact?: boolean; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="cc-ico">
        <Icon icon={n.icon} size={13} />
      </span>
      <span className="cc-name truncate">{n.name}</span>
      {tone && isAlert(tone) && <i className="cc-glow-dot" style={{ "--tone": TONE_COLOR[tone] } as CSSProperties} />}
      <span className="ml-auto" />
      {n.runtime && <RuntimeTag runtime={n.runtime} compact={compact || (!!tone && isAlert(tone))} />}
      {children}
    </div>
  );
}

const RUNTIME_LABEL: Record<Runtime, string> = { typescript: "TypeScript", python: "Python", nodedotjs: "Node.js", rust: "Rust", go: "Go" };

function RuntimeTag({ runtime, compact }: { runtime: Runtime; compact?: boolean }) {
  return (
    <span className="cc-runtime" title={`Built with ${RUNTIME_LABEL[runtime]}`}>
      <Icon icon={runtime} size={11} />
      {!compact && RUNTIME_LABEL[runtime]}
    </span>
  );
}

function Toggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      className="cc-toggle"
      title={open ? "Close" : "Show what runs inside"}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      <ChevronDownIcon className={`size-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
    </button>
  );
}

const runtimeOf = (n: NodeDef) => (n.runtime ? RUNTIME_LABEL[n.runtime] : undefined);

/** The trouble an agent card names: its own status, or a failed task when the agent itself is fine. */
function agentAlert(n: NodeDef, pending: Approval[], decisions: Decisions): { tone: Tone; text: string } | null {
  const live = liveStatus(n, pending);
  if (isAlert(live.tone)) return { tone: live.tone, text: live.status };
  const failed = (n.tasks ?? []).map((t) => liveTask(t, decisions)).filter((t) => t.status === "failed").length;
  return failed ? { tone: "red", text: `${failed} task${failed > 1 ? "s" : ""} failed` } : null;
}

function AgentBody({ n, pending, decisions }: { n: NodeDef; pending: Approval[]; decisions: Decisions }) {
  const alert = agentAlert(n, pending, decisions);
  return (
    <div className="flex h-full flex-col p-3.5">
      <div className="flex items-center gap-2.5">
        <span className="cc-avatar">
          <Icon icon={n.icon} size={16} />
          {n.runtime && (
            <span className="cc-avatar-badge" title={RUNTIME_LABEL[n.runtime]}>
              <Icon icon={n.runtime} size={9} />
            </span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <div className="cc-name truncate">{n.name}</div>
          {alert ? <AlertLine tone={alert.tone} text={alert.text} /> : <div className="cc-sub truncate">{modelName(n.model)}</div>}
        </div>
      </div>
      <div className="mt-auto">
        <RunSlots n={n} tasks={(n.tasks ?? []).map((t) => liveTask(t, decisions))} />
      </div>
    </div>
  );
}

function ServiceBody({ n, pending }: { n: NodeDef; pending: Approval[] }) {
  const live = liveStatus(n, pending);
  return (
    <div className="flex h-full flex-col p-3.5">
      <CardHead n={n} tone={live.tone} />
      <div className="mt-auto min-w-0">
        <div className="cc-main truncate">{n.main}</div>
        <div className="cc-sub truncate">{n.quiet}</div>
      </div>
    </div>
  );
}

function CapsuleBody({ n }: { n: NodeDef }) {
  return (
    <div className="flex h-full items-center gap-2.5 pl-2.5 pr-6">
      <span className="cc-ico cc-ico-lg">
        <Icon icon={n.icon} size={14} />
      </span>
      <div className="min-w-0">
        <div className="cc-name truncate">{n.name}</div>
        <div className="truncate text-[11.5px] cc-quiet">{n.main}</div>
      </div>
    </div>
  );
}

function StoreBody({ n }: { n: NodeDef }) {
  const storage = n.attachments?.find((a) => a.fill !== undefined);
  return (
    <div className="flex h-full">
      <div className="cc-store-well">
        <Icon icon={n.icon} size={20} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-2 px-3">
        <div className="flex items-baseline gap-2">
          <span className="cc-name truncate">{n.name}</span>
          {/* Open-source engines name the managed product they run on. */}
          {["postgres", "redis"].includes(n.id) && <span className="ml-auto shrink-0 text-[11.5px] cc-faint">{n.sub}</span>}
        </div>
        <div className="flex items-center gap-2.5 text-[11.5px] cc-quiet">
          <span className="shrink-0">{n.quiet}</span>
          {storage && (
            <span className="flex-1">
              <Bar value={storage.fill!} tone="fg" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

/** The mcp-gateway leads with the approvals waiting. */
function GatewayBody({ n, pending }: { n: NodeDef; pending: Approval[] }) {
  const live = liveStatus(n, pending);
  return (
    <div className="flex h-full flex-col p-3.5">
      <CardHead n={n} tone={live.tone} />
      <div className="mt-auto flex min-w-0 items-baseline gap-2">
        <span className="cc-big tabular-nums">{pending.length || "1.4k"}</span>
        <span className="truncate text-[12px] cc-quiet">{pending.length ? `approval${pending.length > 1 ? "s" : ""} waiting` : "tool calls an hour"}</span>
      </div>
    </div>
  );
}

/** Closed, it shows the path an event takes. Open, it lists each process. */
function GroupBody({ n, open, onToggle }: { n: NodeDef; open: boolean; onToggle: () => void }) {
  const parts = n.parts ?? [];
  return (
    <div className="flex h-full flex-col p-3.5">
      <CardHead n={n} compact>
        <Toggle open={open} onToggle={onToggle} />
      </CardHead>
      {open ? (
        <div className="cc-log-in mt-2.5">
          {parts.map((p) => (
            <div key={p.name} className="cc-part">
              <span className="cc-ico">
                <p.icon className="size-3" strokeWidth={1.8} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-medium">{p.name}</div>
                <div className="truncate text-[11.5px] cc-quiet">{p.main}</div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-auto">
          <div className="cc-pipe">
            {parts.map((p, i) => (
              <span key={p.name} className="contents">
                {i > 0 && <i className="cc-pipe-link" />}
                <span className="cc-pipe-step">{p.short}</span>
              </span>
            ))}
          </div>
          <div className="cc-sub truncate">
            {n.main}, {n.quiet?.toLowerCase()}
          </div>
        </div>
      )}
    </div>
  );
}

/** Closed, it says what the gateway does and shows today's spend. Open, it lists each step a request passes. */
function GovernanceBody({ n, pending, open, onToggle }: { n: NodeDef; pending: Approval[]; open: boolean; onToggle: () => void }) {
  const live = liveStatus(n, pending);
  const parts = n.parts ?? [];
  return (
    <div className="flex h-full flex-col p-3.5">
      <CardHead n={n}>
        <Toggle open={open} onToggle={onToggle} />
      </CardHead>
      <div className="cc-sub truncate">{n.quiet}</div>
      {open ? (
        <div className="cc-log-in mt-3">
          {parts.map((p) => (
            <div key={p.name} className="cc-step">
              <span className="cc-ico">
                <p.icon className="size-3" strokeWidth={1.8} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12px] font-medium leading-[15px]">{p.name}</div>
                <div className="truncate text-[11px] leading-[15px]" style={{ color: p.tone ? TONE_COLOR[p.tone] : "var(--cc-quiet)" }}>
                  {p.main}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-auto flex items-center gap-3.5 pt-3">
          <Ring value={SPEND / BUDGET} size={56} label={String(Math.round((SPEND / BUDGET) * 100))} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-1.5">
              <span className="cc-big tabular-nums">${SPEND.toFixed(0)}</span>
              <span className="truncate text-[12px] cc-quiet">of ${BUDGET} today</span>
            </div>
            {isAlert(live.tone) && <AlertLine tone={live.tone} text={live.status} />}
          </div>
        </div>
      )}
    </div>
  );
}

function AlertLine({ tone, text }: { tone: Tone; text: string }) {
  return (
    <div className="cc-alert" style={{ "--tone": TONE_COLOR[tone] } as CSSProperties}>
      <i className="cc-glow-dot" />
      <span className="truncate">{text}</span>
    </div>
  );
}

const TASK_TONE: Record<TaskStatus, Tone> = { running: "ice", waiting: "warn", failed: "red", queued: "muted" };
const TASK_LABEL: Record<TaskStatus, string> = { running: "Running", waiting: "Needs approval", failed: "Failed", queued: "Queued" };

const TASK_ORDER: TaskStatus[] = ["waiting", "failed", "running", "queued"];

/** Counts of an agent's runs: in progress, waiting for approval and queued. */
function runCounts(tasks: Task[]) {
  const waiting = tasks.filter((t) => t.status === "waiting").length;
  const busy = waiting + tasks.filter((t) => t.status === "running").length;
  return { waiting, busy, queued: tasks.filter((t) => t.status === "queued").length };
}

/** One dot per run slot, so parallel work shows at a glance. Hovering lists every task. */
function RunSlots({ n, tasks }: { n: NodeDef; tasks: Task[] }) {
  const { waiting, busy, queued } = runCounts(tasks);
  const total = n.slots ?? 4;
  const text = busy ? `${busy} of ${total} busy${queued ? `, ${queued} queued` : ""}` : n.tone === "muted" ? n.status : "Idle";
  const sorted = [...tasks].sort((a, b) => TASK_ORDER.indexOf(a.status) - TASK_ORDER.indexOf(b.status));
  return (
    <span className="group/tasks relative flex min-w-0 items-center gap-2.5" onClick={(e) => e.stopPropagation()}>
      <Slots total={total} busy={busy} waiting={waiting} />
      <span className="truncate text-[12px] cc-quiet">{text}</span>
      {sorted.length > 0 && (
        <div className="cc-panel invisible absolute left-0 top-full z-30 mt-2 w-[320px] translate-y-1 p-1.5 opacity-0 transition-all duration-200 group-hover/tasks:visible group-hover/tasks:translate-y-0 group-hover/tasks:opacity-100">
          {sorted.map((t) => (
            <TaskRow key={t.id} task={t} />
          ))}
        </div>
      )}
    </span>
  );
}

const clock = (t: number) => new Date(t).toTimeString().slice(0, 8);


// ─── Board view ─────────────────────────────────────────────────────────────

/** Vendor colours, keyed by node id. */
const BRAND_BG: Record<string, string> = {
  github: "#24292f",
  linear: "#5e6ad2",
  sentry: "#362d59",
  posthog: "#1d1f27",
  notion: "#37352f",
  postgres: "#336791",
  slack: "#4a154b",
};

/** The node the board gives its largest tile: the first one with a named problem. */
const HERO = NODE_LIST.find((n) => n.headline)!;

function BoardView({
  pending,
  decisions,
  selectedId,
  onSelect,
  panelOpen,
  alerts,
  onDecide,
  onShowCanvas,
}: ViewProps & { alerts: Alert[]; onDecide: Decide; onShowCanvas: () => void }) {
  const tile = (id: string) => ({ id, selected: selectedId === id, onSelect });
  const agentTile = (a: NodeDef) => {
    const tasks = (a.tasks ?? []).map((t) => liveTask(t, decisions));
    const alert = agentAlert(a, pending, decisions);
    const { busy, waiting } = runCounts(tasks);
    const total = a.slots ?? 4;
    return (
      <Tile
        key={a.id}
        {...tile(a.id)}
        title={a.name}
        sub={`${modelName(a.model)}, ${runtimeOf(a)}${a.local ? ", on Lee's MacBook" : ""}`}
        status={alert ? <StatusText tone={alert.tone} text={alert.text} /> : <StatusText tone="ok" text={busy ? `${busy} of ${total} busy` : a.tone === "muted" ? a.status : "Idle"} />}
        art={<Slots total={total} busy={busy} waiting={waiting} cols={4} large />}
      />
    );
  };
  const brandTile = (id: string) => {
    const m = node(id);
    return (
      <Tile
        key={id}
        {...tile(id)}
        title={m.name}
        sub={`Hosted, ${m.metrics?.[0]}`}
        status={<StatusText tone={m.tone} text={m.tone === "ok" ? (m.metrics?.[1] ?? m.status) : m.status} />}
        art={<Brand id={id} />}
      />
    );
  };
  const gateway = node("gateway");
  const models = node("models");
  const near = node("incident-responder").usage!;
  const mcpTrouble = MCP.filter((m) => m.tone !== "ok");

  return (
    <div className="cc-scroll absolute inset-0 overflow-auto" onClick={() => onSelect(null)}>
      <div className="cc-board-wrap relative min-w-[640px] pb-8 pl-7 pt-[84px] transition-[padding] duration-300" style={{ paddingRight: panelOpen ? PANEL_W + 36 : 28 }}>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[320px] overflow-hidden" aria-hidden>
          <div className="cc-ghost">Production</div>
        </div>
        <header className="relative flex flex-wrap items-end gap-x-12 gap-y-8">
          <div className="shrink-0">
            <h1 className="cc-hero-title">
              Acris
              <br />
              production
            </h1>
            <div className="mt-4 flex gap-5 text-[12.5px]">
              <Stat value={`${PODS_READY}/${allPods.length}`} label="pods ready" />
              <Stat value={String(pending.length)} label={pending.length === 1 ? "approval" : "approvals"} />
              <Stat value={`$${SPEND.toFixed(0)}`} label={`of $${BUDGET} today`} />
            </div>
            {alerts.length > 0 && (
              <button
                className="cc-cta mt-4"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(alerts[0].node, alerts[0].tab);
                }}
              >
                {alerts.length} need attention <b>Review</b>
              </button>
            )}
          </div>
          <RequestPath pending={pending.length} onSelect={onSelect} onShowCanvas={onShowCanvas} />
        </header>

        <div className="cc-board relative mt-9">
          <Tile id="" title="" onSelect={onShowCanvas} status={<StatusText tone="ok" text={`${ENTRIES.length} sources`} />}>
            <div className="cc-cat">
              Entry<b>points</b>
            </div>
            <div className="cc-tile-row">
              <Glyphs ids={ENTRIES.map((e) => e.id)} onSelect={onSelect} />
            </div>
          </Tile>
          <Tile {...tile("server")} title="acris-server" sub={`TypeScript, v${shortVersion(node("server").version)}`} status={<StatusText tone="ok" text="184 req/min" />} art={<Covers pods={node("server").pods!} />} />
          <Tile {...tile("identity")} title="Identity" sub="Okta OIDC, ES256" status={<StatusText tone="ok" text="9 agent tokens" />} art={<Glyph icon={KeyRoundIcon} />} />
          <Tile
            {...tile("gateway")}
            span={2}
            title="mcp-gateway"
            sub="TypeScript, 1.4k calls an hour"
            status={<StatusText tone={pending.length ? "warn" : "ok"} text={pending.length ? `${pending.length} approval${pending.length > 1 ? "s" : ""} waiting` : "No approvals waiting"} />}
            art={pending.length ? undefined : <Covers pods={gateway.pods!} />}
          >
            {pending.length > 0 && (
              <div className="cc-approvals">
                {pending.map((a) => (
                  <MiniApproval key={a.id} approval={a} onDecide={onDecide} />
                ))}
              </div>
            )}
          </Tile>
          <Tile id="" title="" onSelect={onShowCanvas} status={<StatusText tone={mcpTrouble.length ? "warn" : "ok"} text={mcpTrouble.length ? `${mcpTrouble[0].name} rate limited` : `${MCP.length} connected`} />}>
            <div className="cc-cat">
              MCP<b>servers</b>
            </div>
            <div className="cc-tile-row">
              <Brands ids={MCP.map((m) => m.id)} onSelect={onSelect} />
            </div>
          </Tile>

          {agentTile(node("incident-responder"))}
          <Tile {...tile(HERO.id)} span={2} rows={2} hot art={<Ring value={near.spend / near.budget} size={96} label={String(Math.round((near.spend / near.budget) * 100))} />}>
            <div className="cc-hot-title">{HERO.headline}</div>
            <p className="cc-hot-text">
              It has used ${near.spend.toFixed(2)} of its ${near.budget} daily limit. At the limit, the model gateway blocks its calls until midnight UTC.
            </p>
            <div className="absolute bottom-3.5 left-3.5 flex gap-1.5">
              <button
                className="cc-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(HERO.id);
                }}
              >
                Open limits
              </button>
              <button
                className="cc-btn-ghost"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(HERO.id, "logs");
                }}
              >
                Open logs
              </button>
            </div>
          </Tile>
          {["support-triage", "release-manager", "minions", "oncall-digest"].map((id) => agentTile(node(id)))}
          {["github", "sentry", "posthog"].map(brandTile)}

          {agentTile(node("pr-reviewer"))}
          {agentTile(node("changelog-writer"))}
          <Tile {...tile("postgres")} title="postgres" sub="Cloud SQL, 18.4 of 50 GB" status={<StatusText tone="ok" text="42 connections" />} art={<Brand id="postgres" />} />
          <Tile {...tile("traces")} title="otel-collector" sub={`Go, v${shortVersion(node("traces").version)}, to Cloud Trace`} status={<StatusText tone="ok" text="3.2k spans/min" />} art={<Covers pods={node("traces").pods!} />} />
          <Tile {...tile("slack-service")} title="Slack service" sub="Listener, Pub/Sub, 3 workers" status={<StatusText tone="ok" text="486 events today" />} art={<Brand id="slack" />} />
        </div>
      </div>
    </div>
  );
}

function RequestPath({ pending, onSelect, onShowCanvas }: { pending: number; onSelect: Select; onShowCanvas: () => void }) {
  const steps: { icon: LucideIcon; title: string; sub: string; open: () => void }[] = [
    { icon: UsersIcon, title: "Entry points", sub: `${ENTRIES.length} sources`, open: onShowCanvas },
    { icon: ServerIcon, title: "acris-server", sub: "184 req/min", open: () => onSelect("server") },
    { icon: BotIcon, title: `${AGENTS.length} agents`, sub: `${AGENTS.filter((a) => !a.local).length} in the cluster`, open: onShowCanvas },
    { icon: ShieldCheckIcon, title: "mcp-gateway", sub: pending ? `${pending} waiting` : "Nothing waiting", open: () => onSelect("gateway") },
    { icon: PlugIcon, title: `${MCP.length} MCP servers`, sub: "Hosted by vendors", open: onShowCanvas },
  ];
  return (
    <div className="min-w-[560px] flex-1 pb-1">
      <div className="mb-3 text-[12.5px] cc-muted">Request path</div>
      <div className="relative flex justify-between gap-3">
        <div className="cc-path-line">
          <i />
        </div>
        {steps.map((s) => (
          <button
            key={s.title}
            className="cc-chip"
            onClick={(e) => {
              e.stopPropagation();
              s.open();
            }}
          >
            <s.icon className="size-4 shrink-0 cc-muted" strokeWidth={1.8} />
            <span className="min-w-0">
              <span className="cc-chip-title">{s.title}</span>
              <span className="cc-chip-sub">{s.sub}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}



function Covers({ pods, large }: { pods: Pod[]; large?: boolean }) {
  return (
    <div className={`cc-covers ${large ? "cc-covers-lg" : ""}`}>
      {pods.slice(0, 4).map((p) => (
        <i key={p.name} data-bad={p.status !== "Running" ? "" : undefined} />
      ))}
    </div>
  );
}

function Brand({ id }: { id: string }) {
  return (
    <span className="cc-brand" style={{ background: BRAND_BG[id] }}>
      <Icon icon={node(id).icon} size={18} mono />
    </span>
  );
}

function Brands({ ids, onSelect }: { ids: string[]; onSelect: Select }) {
  return (
    <div className="flex">
      {ids.map((id) => (
        <button
          key={id}
          className="cc-brand cc-brand-sm"
          title={node(id).name}
          style={{ background: BRAND_BG[id] }}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(id);
          }}
        >
          <Icon icon={node(id).icon} size={14} mono />
        </button>
      ))}
    </div>
  );
}

function Glyph({ icon }: { icon: LucideIcon | string }) {
  return (
    <span className="cc-glyph cc-glyph-lg">
      <Icon icon={icon} size={18} />
    </span>
  );
}

function Glyphs({ ids, onSelect }: { ids: string[]; onSelect: Select }) {
  return (
    <div className="flex">
      {ids.map((id) => (
        <button
          key={id}
          className="cc-glyph"
          title={node(id).name}
          onClick={(e) => {
            e.stopPropagation();
            onSelect(id);
          }}
        >
          <Icon icon={node(id).icon} size={14} />
        </button>
      ))}
    </div>
  );
}

/** Lit dots are runs in progress. Amber ones wait for approval. */
function Slots({ total, busy, waiting = 0, cols = 8, large }: { total: number; busy: number; waiting?: number; cols?: number; large?: boolean }) {
  return (
    <div className="cc-slots" data-large={large ? "" : undefined} style={{ gridTemplateColumns: `repeat(${Math.min(cols, total)}, auto)` }}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} data-state={i < waiting ? "warn" : i < busy ? "busy" : undefined} />
      ))}
    </div>
  );
}

function MiniApproval({ approval: a, onDecide }: { approval: Approval; onDecide: Decide }) {
  const act = (d: "approved" | "rejected") => (e: ReactMouseEvent) => {
    e.stopPropagation();
    onDecide(a, d);
  };
  return (
    <div className="cc-mini-approval">
      <div className="truncate text-[12px] font-medium">
        {node(a.server).name}.{a.tool}
      </div>
      <div className="truncate text-[11px] cc-quiet">
        {node(a.agent).name} for {a.user.split("@")[0]}
      </div>
      <div className="mt-1.5 flex gap-1">
        <button className="cc-btn cc-btn-xs" onClick={act("approved")}>
          Approve
        </button>
        <button className="cc-btn-ghost cc-btn-xs" onClick={act("rejected")}>
          Reject
        </button>
      </div>
    </div>
  );
}

// ─── Detail panel (shared by both views) ────────────────────────────────────

const KIND_LABEL: Record<Kind, string> = { entry: "Entry point", service: "Service", agent: "Agent", mcp: "MCP server", vendor: "Hosted service" };

function tabsOf(n: NodeDef): Tab[] {
  const tabs: Tab[] = ["overview"];
  if (n.pods) tabs.push("replicas");
  if (n.deploys) tabs.push("deployments");
  if (n.kind !== "entry" && n.kind !== "vendor") tabs.push("logs");
  return tabs;
}

function Panel({
  node: n,
  tab,
  onTab,
  pending,
  decisions,
  onDecide,
  feed,
  onSelect,
  onClose,
  rolledBack,
  onRollBack,
}: {
  node: NodeDef;
  tab: Tab;
  onTab: (t: Tab) => void;
  pending: Approval[];
  decisions: Decisions;
  onDecide: Decide;
  feed: Feed;
  onSelect: (id: string) => void;
  onClose: () => void;
  rolledBack: boolean;
  onRollBack: () => void;
}) {
  const tabs = tabsOf(n);
  const current = tabs.includes(tab) ? tab : "overview";
  const failing = n.pods?.some((p) => p.status !== "Running");
  const previous = n.deploys?.find((d) => d.status === "Removed");
  const meta = [n.model && modelName(n.model), runtimeOf(n), n.version && `v${shortVersion(n.version)}`].filter(Boolean).join(", ") || KIND_LABEL[n.kind];
  return (
    <motion.aside
      initial={{ x: 24, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 24, opacity: 0 }}
      transition={{ type: "spring", stiffness: 420, damping: 38 }}
      className="cc-panel absolute bottom-4 right-4 top-16 z-40 flex flex-col overflow-hidden"
      style={{ width: PANEL_W }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-5 pt-4">
        <div className="flex items-center gap-2 text-[12px]">
          <span className="cc-muted">
            <Icon icon={n.icon} size={13} />
          </span>
          <span className="font-medium" style={{ color: "var(--cc-label)" }}>
            {n.name}
          </span>
          <span className="ml-auto truncate cc-quiet">{meta}</span>
          <button onClick={onClose} className="-mr-2 rounded-full p-1.5 transition-colors hover:bg-[var(--cc-hover)]" title="Close">
            <XIcon className="size-3.5 cc-muted" />
          </button>
        </div>
        <p className="cc-panel-hero">{summaryOf(n, pending)}</p>
        {failing && (
          <div className="mt-4 flex gap-2">
            {previous && (
              <button className="cc-btn" disabled={rolledBack} onClick={onRollBack}>
                {rolledBack ? "Rollback started" : `Roll back to ${shortVersion(previous.version)}`}
              </button>
            )}
            <button className="cc-btn-ghost" onClick={() => onTab("logs")}>
              Open logs
            </button>
          </div>
        )}
      </div>
      {tabs.length > 1 && (
        <div className="cc-seg-track mx-4 mt-5">
          <Segmented
            id="tab"
            value={current}
            onChange={onTab}
            options={tabs.map((t): [Tab, ReactNode] => [
              t,
              <span key={t} className="capitalize">
                {t}
                {t === "replicas" && <span className="ml-1 cc-faint">{n.pods?.length}</span>}
              </span>,
            ])}
          />
        </div>
      )}
      <div className="cc-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-5">
        {current === "overview" && <Overview n={n} pending={pending} decisions={decisions} onDecide={onDecide} feed={feed} onSelect={onSelect} />}
        {current === "replicas" && <PodList pods={n.pods ?? []} />}
        {current === "deployments" && <Deployments n={n} />}
        {current === "logs" && <LogView key={n.id} n={n} />}
      </div>
    </motion.aside>
  );
}

function Overview({
  n,
  pending,
  decisions,
  onDecide,
  feed,
  onSelect,
}: {
  n: NodeDef;
  pending: Approval[];
  decisions: Decisions;
  onDecide: Decide;
  feed: Feed;
  onSelect: (id: string) => void;
}) {
  const approvals = pending.filter((p) => n.id === "gateway" || p.agent === n.id || p.server === n.id);
  return (
    <div className="flex flex-col gap-7">
      {approvals.length > 0 && (
        <Section title="Waiting for your approval">
          <div className="flex flex-col gap-2">
            {approvals.map((a) => (
              <ApprovalCard key={a.id} approval={a} onDecide={onDecide} />
            ))}
          </div>
        </Section>
      )}
      <p className="text-[13px] leading-[1.6] cc-muted">{n.about}</p>

      {n.kind === "agent" && <AgentOverview n={n} decisions={decisions} onSelect={onSelect} />}
      {n.id === "gateway" && <GatewayOverview feed={feed} onSelect={onSelect} />}
      {n.id === "identity" && <IdentityOverview />}
      {n.id === "models" && <ModelsOverview feed={feed} onSelect={onSelect} />}
      {n.id === "minions" && (
        <Section title="Sandboxes in use">
          <PodList pods={SANDBOX_PODS} />
        </Section>
      )}
      {n.kind === "mcp" && <McpOverview n={n} feed={feed} onSelect={onSelect} />}
      {n.kind === "entry" && (
        <Section title="Starts runs on">
          <NodeLinks ids={AGENTS.filter((a) => a.triggers?.includes(n.id)).map((a) => a.id)} onSelect={onSelect} empty="Calls the API only. It starts no runs." />
        </Section>
      )}

      {n.parts && (
        <Section title="Inside">
          <div className="flex flex-col gap-3.5">
            {n.parts.map((p) => (
              <div key={p.name} className="flex gap-2.5 text-[12px]">
                <span className="cc-ico mt-px">
                  <p.icon className="size-3" strokeWidth={1.8} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex gap-2">
                    <span className="font-medium">{p.name}</span>
                    <span className="cc-faint">{p.kind}</span>
                    {p.pods && <span className="ml-auto cc-muted">{p.pods.length} replicas</span>}
                  </div>
                  <div className="mt-0.5 leading-[1.5] cc-muted">
                    {p.main}. {p.quiet}.
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}
      {n.attachments && (
        <Section title="Attached">
          <div className="flex flex-col gap-3">
            {n.attachments.map((a) => (
              <div key={a.label} className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2 text-[12px]">
                  <span className="cc-muted">
                    <Icon icon={a.icon} size={13} />
                  </span>
                  <span className="font-medium">{a.label}</span>
                  <span className="ml-auto text-[11.5px] tabular-nums cc-muted">{a.value}</span>
                </div>
                {a.fill !== undefined && <Bar value={a.fill} tone={a.fill > 0.6 ? "warn" : "fg"} />}
              </div>
            ))}
          </div>
        </Section>
      )}
      {n.fields && (
        <Section title="Details">
          <Fields fields={n.fields} />
        </Section>
      )}
    </div>
  );
}

function AgentOverview({ n, decisions, onSelect }: { n: NodeDef; decisions: Decisions; onSelect: (id: string) => void }) {
  const tasks = (n.tasks ?? []).map((t) => liveTask(t, decisions));
  const u = n.usage!;
  const share = u.spend / u.budget;
  const failed = n.pods?.some((p) => p.status !== "Running") || tasks.some((t) => t.status === "failed");
  return (
    <>
      <Section title="Tasks">
        {tasks.length ? (
          <div className="-mx-2.5 flex flex-col">
            {tasks.map((t) => (
              <TaskRow key={t.id} task={t} />
            ))}
          </div>
        ) : (
          <div className="text-[12px] cc-faint">No tasks right now.</div>
        )}
      </Section>
      <Section title="Runs per hour">
        <Histogram values={runSeries(n)} marks={failed ? [11] : []} labels={["12 hours ago", "Now"]} />
      </Section>
      <Section title="In the last hour">
        <div className="grid grid-cols-4 gap-2">
          <Metric label="Runs" value={u.runs} />
          <Metric label="p95" value={u.p95} />
          <Metric label="Errors" value={u.errors} tone={parseFloat(u.errors) > 5 ? "red" : undefined} />
          <Metric label="Tokens" value={u.tokens} />
        </div>
        <div className="mt-3 flex items-center justify-between text-[11.5px]">
          <span className="cc-muted">Model spend today</span>
          <span className="font-medium tabular-nums">
            ${u.spend.toFixed(2)} <span className="font-normal cc-faint">of ${u.budget}</span>
          </span>
        </div>
        <div className="mt-1.5">
          <Bar value={share} tone={share > 0.8 ? "warn" : "fg"} />
        </div>
      </Section>
      <Section title="Gateway rules">
        <AccessTable rows={(n.access ?? []).map((a) => ({ who: node(a.server).name, id: a.server, tools: a.tools, effect: a.effect }))} onSelect={onSelect} />
      </Section>
      <Section title="Started by">
        <NodeLinks ids={n.triggers ?? []} onSelect={onSelect} />
      </Section>
      <Section title="Identity">
        <Fields
          fields={[
            ["Agent token", `sub agent:${n.id}`],
            ["Token id", n.id === "pr-reviewer" ? "jti 2b71…e0c, reissued 2m ago after a restart" : "jti 8f3c…41a, issued at pod start"],
            ["Acting for users", "User token, sub user, act agent, 5 min"],
            ["Model", n.model ?? ""],
            ["Image", `images/agents/${n.id}:${n.version}`],
          ]}
        />
      </Section>
    </>
  );
}

function GatewayOverview({ feed, onSelect }: { feed: Feed; onSelect: (id: string) => void }) {
  const rows = AGENTS.flatMap((a) => (a.access ?? []).map((x) => ({ who: a.id, id: a.id, tools: `${node(x.server).name}: ${x.tools}`, effect: x.effect })));
  return (
    <>
      <Section title="Decisions in the last hour">
        <div className="grid grid-cols-4 gap-2">
          <Metric label="Allowed" value="1,382" />
          <Metric label="Denied" value="12" tone="red" />
          <Metric label="Approved" value="4" />
          <Metric label="Expired" value="1" tone="warn" />
        </div>
      </Section>
      <Section title="Recent decisions">
        <AuditList feed={feed} filter={(e) => ["allowed", "denied", "429", "approved", "rejected"].includes(e.result)} onSelect={onSelect} />
      </Section>
      <Section title={`All rules (${rows.length})`}>
        <AccessTable rows={rows} onSelect={onSelect} />
      </Section>
    </>
  );
}

function IdentityOverview() {
  return (
    <>
      <Section title="Active agent tokens">
        <div className="flex flex-col">
          {AGENTS.map((a) => (
            <div key={a.id} className="flex items-center gap-2 border-b py-1.5 text-[12px] last:border-0" style={{ borderColor: "var(--cc-line)" }}>
              <span className="font-medium">{a.name}</span>
              <span className="ml-auto font-mono text-[10.5px] cc-faint">{a.id === "pr-reviewer" ? "jti 2b71…e0c, 2m" : `jti ${a.version?.slice(-4)}…${a.id.length}a, 2d`}</span>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Recent token events">
        <div className="flex flex-col gap-1.5 font-mono text-[11px]">
          {[
            ["2m", "revoked", "agent:pr-reviewer, jti 9d04…b17, pod restart"],
            ["2m", "issued", "agent:pr-reviewer, jti 2b71…e0c"],
            ["3m", "issued", "user:lee@acris.dev, act release-manager"],
            ["6m", "issued", "user:maya@acris.dev, act incident-responder"],
            ["41d", "rotated", "ES256 signing key, kid 7c1e…a90"],
          ].map(([age, what, detail]) => (
            <div key={detail} className="flex gap-2">
              <span className="w-8 shrink-0 cc-faint">{age}</span>
              <span className="w-16 shrink-0" style={{ color: what === "revoked" ? TONE_COLOR.red : undefined }}>
                {what}
              </span>
              <span className="truncate cc-muted">{detail}</span>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}

/** Today's model spend, which adds up to SPEND. */
const MODEL_SPEND = [
  { label: "Opus 5.5", value: 101 },
  { label: "Sonnet 5.5", value: 31 },
  { label: "Haiku 5.5", value: 6 },
  { label: "OpenAI embeddings", value: 4 },
];
/** Requests every five minutes over the last hour. Two intervals had blocked requests. */
const MODEL_REQUESTS = [212, 248, 231, 265, 290, 244, 238, 301, 276, 259, 282, 268];
const LIMITS: { scope: string; who: string; id?: string; limit: string; used: number }[] = [
  { scope: "Agent", who: "Incident responder", id: "incident-responder", limit: "$25 a day", used: 0.82 },
  { scope: "Agent", who: "Minions", id: "minions", limit: "$150 a day", used: 0.68 },
  { scope: "Person", who: "priya@acris.dev", limit: "$15 a day", used: 1 },
  { scope: "Team", who: "Platform", limit: "$120 a day", used: 0.53 },
  { scope: "Provider", who: "Anthropic", id: "anthropic", limit: "4M tokens a minute", used: 0.64 },
];

function ModelsOverview({ feed, onSelect }: { feed: Feed; onSelect: (id: string) => void }) {
  return (
    <>
      <Section title="Spend today">
        <div className="flex items-center gap-4">
          <Ring value={SPEND / BUDGET} size={76} label={`$${SPEND.toFixed(0)}`} />
          <div className="text-[12px] leading-[1.6] cc-muted">
            <div>
              <span className="font-medium" style={{ color: "var(--cc-fg)" }}>
                {Math.round((SPEND / BUDGET) * 100)}%
              </span>{" "}
              of the ${BUDGET} daily budget
            </div>
            <div>1.2M tokens an hour</div>
          </div>
        </div>
        <div className="mt-4">
          <ShareBar parts={MODEL_SPEND} />
        </div>
      </Section>
      <Section title="Requests in the last hour">
        <div className="grid grid-cols-4 gap-2">
          <Metric label="Allowed" value="3,111" />
          <Metric label="Blocked" value="3" tone="red" />
          <Metric label="Redacted" value="5" tone="warn" />
          <Metric label="Fell back" value="41" />
        </div>
        <div className="mt-3">
          <Histogram values={MODEL_REQUESTS} marks={[6, 9]} labels={["1 hour ago", "Now"]} />
        </div>
      </Section>
      <Section title="Limits">
        <div className="flex flex-col gap-3">
          {LIMITS.map((l) => (
            <div key={l.who} className="flex flex-col gap-1.5">
              <div className="flex items-baseline gap-2 text-[12px]">
                <span className="w-14 shrink-0 text-[11px] cc-faint">{l.scope}</span>
                {l.id ? (
                  <button className="truncate font-medium hover:underline" onClick={() => onSelect(l.id!)}>
                    {l.who}
                  </button>
                ) : (
                  <span className="truncate font-medium">{l.who}</span>
                )}
                <span className="ml-auto shrink-0 text-[11.5px] tabular-nums" style={{ color: l.used >= 1 ? TONE_COLOR.red : "var(--cc-muted)" }}>
                  {Math.round(l.used * 100)}% of {l.limit}
                </span>
              </div>
              <Bar value={l.used} tone={l.used >= 1 ? "red" : l.used > 0.8 ? "warn" : "fg"} />
            </div>
          ))}
        </div>
      </Section>
      <Section title="Recent decisions">
        <AuditList feed={feed} filter={(e) => e.node === "models"} onSelect={onSelect} />
      </Section>
      <Section title="Spend by agent today">
        <div className="flex flex-col gap-3">
          {[...AGENTS]
            .sort((a, b) => b.usage!.spend - a.usage!.spend)
            .map((a) => {
              const share = a.usage!.spend / a.usage!.budget;
              return (
                <button key={a.id} onClick={() => onSelect(a.id)} className="flex flex-col gap-1.5 text-left">
                  <div className="flex w-full items-center text-[12px]">
                    <span className="font-medium">{a.name}</span>
                    <span className="ml-2 text-[11px] cc-faint">{modelName(a.model)}</span>
                    <span className="ml-auto text-[11.5px] tabular-nums cc-muted">
                      ${a.usage!.spend.toFixed(2)} of ${a.usage!.budget}
                    </span>
                  </div>
                  <Bar value={share} tone={share > 0.8 ? "warn" : "fg"} />
                </button>
              );
            })}
        </div>
      </Section>
    </>
  );
}

function McpOverview({ n, feed, onSelect }: { n: NodeDef; feed: Feed; onSelect: (id: string) => void }) {
  const rows = AGENTS.flatMap((a) => (a.access ?? []).filter((x) => x.server === n.id).map((x) => ({ who: a.id, id: a.id, tools: x.tools, effect: x.effect })));
  return (
    <>
      <Section title="Agents with access">
        <AccessTable rows={rows} onSelect={onSelect} />
      </Section>
      <Section title="Recent calls">
        <AuditList feed={feed} filter={(e) => e.node === n.id} onSelect={onSelect} />
      </Section>
    </>
  );
}

const POD_LABEL: Record<PodStatus, string> = { Running: "Running", CrashLoopBackOff: "Crash loop", Pending: "Pending" };
const POD_TONE: Record<PodStatus, Tone> = { Running: "ok", CrashLoopBackOff: "red", Pending: "warn" };

function PodList({ pods }: { pods: Pod[] }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {pods.map((p) => {
        const bad = p.status !== "Running";
        const tone = POD_TONE[p.status];
        return (
          <div key={p.name} className="cc-thumb" data-bad={bad ? "" : undefined}>
            <div className="flex items-center gap-2">
              <span className="truncate font-mono text-[11.5px]">{p.name.startsWith("sbx-") ? p.name : p.name.split("-").pop()}</span>
              <span className="ml-auto shrink-0 text-[11px]" style={{ color: bad ? TONE_COLOR[tone] : "var(--cc-quiet)" }}>
                {POD_LABEL[p.status]}
              </span>
            </div>
            <div className="mt-1 line-clamp-2 min-h-[30px] text-[11px] leading-[15px]" style={{ color: bad ? TONE_COLOR[tone] : "var(--cc-quiet)" }}>
              {p.note ?? `${p.zone}, up ${p.age}`}
            </div>
            <div className="mt-3 flex flex-col gap-2 text-[10.5px] cc-quiet">
              <div>
                <div className="mb-1 flex justify-between">
                  <span>CPU</span>
                  <span className="tabular-nums">{p.cpu}%</span>
                </div>
                <Bar value={p.cpu / 100} tone={p.cpu > 80 ? "warn" : "fg"} />
              </div>
              <div>
                <div className="mb-1 flex justify-between">
                  <span>Memory</span>
                  <span className="tabular-nums">
                    {p.mem} of {p.memLimit} MiB
                  </span>
                </div>
                <Bar value={p.mem / p.memLimit} tone={p.mem >= p.memLimit ? "red" : "fg"} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const DEPLOY_TONE: Record<Deploy["status"], Tone> = { Active: "ok", Removed: "muted", Failed: "red", "Rolled back": "warn" };

function Deployments({ n }: { n: NodeDef }) {
  return (
    <div className="flex flex-col">
      {(n.deploys ?? []).map((d) => (
        <div key={d.version} className="flex items-start gap-3 border-b py-3 last:border-0" style={{ borderColor: "var(--cc-line)" }}>
          <span className="mt-1">
            <Dot tone={DEPLOY_TONE[d.status]} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[12.5px] font-medium">{d.message}</div>
            <div className="mt-0.5 text-[11px] cc-faint">
              <span className="font-mono">{d.version}</span> by {d.author}, {d.age} ago
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <span className="text-[11.5px] font-medium" style={{ color: TONE_COLOR[DEPLOY_TONE[d.status]] }}>
              {d.status}
            </span>
            {d.status === "Removed" && <button className="cc-btn-ghost cc-btn-xs">Roll back</button>}
          </div>
        </div>
      ))}
    </div>
  );
}

type Level = "INFO" | "WARN" | "ERROR" | "DEBUG";
const LEVEL_TONE: Record<Level, Tone> = { INFO: "muted", WARN: "warn", ERROR: "red", DEBUG: "muted" };
type LogMaker = () => [Level, string];

function logMakers(n: NodeDef): LogMaker[] {
  const a = () => pick(AGENTS);
  const ms = () => `${randInt(8, 900)} ms`;
  if (n.kind === "agent") {
    const acc = () => pick(n.access ?? []);
    const makers: LogMaker[] = [
      () => ["INFO", `POST /v1/chat 200 · run ${hex(4)} · trace ${hex(8)}`],
      () => ["INFO", `chat ${n.model} · in ${randInt(2, 40)}.${randInt(0, 9)}k · out ${randInt(120, 1900)} · ${randInt(1, 9)}.${randInt(0, 9)} s`],
      () => {
        const x = acc();
        return ["INFO", `execute_tool ${node(x.server).name}_${pick(TOOL_SAMPLES[x.server])} · ${ms()}`];
      },
      () => ["DEBUG", "GET /health 200"],
    ];
    if (n.id === "minions") makers.push(() => ["INFO", "sbx-7f2a $ pnpm test --filter export"], () => ["INFO", "sbx-44be $ git push origin minion/invoices-pagination"], () => ["INFO", "egress github.com:443 through mcp-gateway"]);
    if (n.resumed || n.id === "incident-responder") makers.push(() => ["WARN", `gateway: ${n.id === "release-manager" ? "github.create_release" : "sentry.resolve_issue"} needs approval, waiting`]);
    return makers;
  }
  switch (n.id) {
    case "server":
      return [() => ["INFO", `POST /api/agents/${a().id}/chat 200 · ${ms()}`], () => ["INFO", "GET /api/traces 200"], () => ["INFO", `helm upgrade agent-${a().id} · revision ${randInt(20, 60)}`], () => ["DEBUG", `stream closed · run ${hex(4)}`]];
    case "slack-service":
      return [
        () => ["INFO", `event app_mention ${pick(["#incidents", "#eng-help"])} · published to slack-events · ${ms()}`],
        () => ["INFO", `worker took event ${hex(6)} · run ${a().id}`],
        () => ["INFO", "chat.postMessage 200 · reply in thread"],
        () => ["DEBUG", `socket ping · ${randInt(30, 70)} ms`],
      ];
    case "identity":
      return [() => ["INFO", `issued user token · sub user:${pick(["maya", "jon", "lee"])}@acris.dev · act agent:${a().id} · exp 5m`], () => ["INFO", "GET /.well-known/jwks.json 200"], () => ["INFO", `verified agent token · agent:${a().id}`]];
    case "gateway":
      return [
        () => ["INFO", `tools/call ${a().id} → ${pick(MCP).name} · allow · ${ms()}`],
        () => ["WARN", "upstream sentry 429 · retry-after 30"],
        () => ["WARN", "tools/call pr-reviewer → github.merge_pull_request · deny · a deny rule matches"],
        () => ["INFO", "approval #3121 pending: github.create_release"],
      ];
    case "models":
      return [
        () => ["INFO", `allow ${a().id} · anthropic · ${randInt(2, 40)}k in · ${ms()}`],
        () => ["WARN", "budget incident-responder at 82%"],
        () => ["WARN", "block minions for priya@acris.dev · over the $15 daily limit"],
        () => ["INFO", "redact support-triage · 1 AWS access key removed"],
        () => ["INFO", "fallback incident-responder · opus 429, served by sonnet"],
        () => ["DEBUG", `audit row written · model_gateway.audit · ${randInt(1, 4)} ms`],
      ];
    case "secrets":
      return [() => ["INFO", `AccessSecretVersion ${pick(["anthropic-api-key", "github-app-key", "sentry-token"])} by ${pick(["mcp-gateway", "model-gateway"])}`]];
    case "traces":
      return [() => ["INFO", `received ${randInt(40, 900)} spans from ${a().id}`], () => ["INFO", `exported ${randInt(2, 9)}k spans to Cloud Trace · ${ms()}`]];
    case "registry":
      return [() => ["INFO", `push images/agents/${a().id}:${hex(7)} · ${randInt(80, 400)} MB`], () => ["INFO", `pull images/server:1.4.0 by acris-k8s-worker-${pick(["03", "07", "11"])}`]];
    case "cloud-trace":
      return [() => ["INFO", `BatchWriteSpans ${randInt(200, 900)} spans from otel-collector · ${ms()}`]];
    case "redis":
      return [() => ["DEBUG", `INCRBYFLOAT spend:agent:${a().id} ${(Math.random() * 0.2).toFixed(3)}`], () => ["DEBUG", `INCR requests:person:${pick(["maya", "jon", "lee"])}`], () => ["INFO", "keys 48k · hit rate 99.2%"]];
    case "postgres":
      return [() => ["INFO", `INSERT ${pick(["acris.audit", "model_gateway.audit"])} · ${randInt(1, 6)} ms`], () => ["INFO", `checkpoint complete · wrote ${randInt(200, 4000)} buffers`], () => ["DEBUG", "autovacuum: table acris.audit"]];
    case "sentry":
      return [() => ["WARN", "429 Too Many Requests · retry-after 30"], () => ["INFO", `tools/call ${pick(TOOL_SAMPLES.sentry)} · ${ms()}`]];
    default:
      return [() => ["INFO", `tools/call ${pick(TOOL_SAMPLES[n.id] ?? ["call"])} · ${ms()}`], () => ["DEBUG", "GET /health 200"]];
  }
}

type LogEntry = { id: number; time: number; pod: string; level: Level; text: string };

function LogView({ n }: { n: NodeDef }) {
  const [makers] = useState(() => logMakers(n));
  const make = (id: number, time: number): LogEntry => {
    const [level, text] = pick(makers)();
    // Crash lines belong to the failing pod, so the log matches the Replicas tab.
    const failing = n.pods?.find((p) => p.status !== "Running");
    const pod = failing && (level === "ERROR" || text.includes("OOMKilled")) ? failing : n.pods ? pick(n.pods) : undefined;
    return { id, time, pod: pod ? (pod.name.split("-").pop() ?? "") : n.name, level, text };
  };
  const [lines, setLines] = useState(() => Array.from({ length: 22 }, (_, i) => make(i, Date.now() - (22 - i) * 2300)));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const timer = window.setInterval(() => setLines((l) => [...l.slice(-150), make(l[l.length - 1].id + 1, Date.now())]), 1500);
    return () => window.clearInterval(timer);
    // `make` only reads values fixed for this mount, since the parent remounts LogView per node.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    // Scroll only the panel body; scrollIntoView would also move the canvas behind it.
    const scroller = box.current?.parentElement;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, [lines]);
  return (
    <div ref={box} className="-mx-1 rounded-2xl p-3 font-mono text-[10.5px] leading-[1.75]" style={{ background: "var(--cc-code)" }}>
      {lines.map((l) => (
        <div key={l.id} className="flex gap-2">
          <span className="shrink-0 cc-faint">{clock(l.time)}</span>
          <span className="w-10 shrink-0 truncate cc-faint">{l.pod}</span>
          <span className="w-10 shrink-0" style={{ color: TONE_COLOR[LEVEL_TONE[l.level]] }}>
            {l.level}
          </span>
          <span className="min-w-0 break-words" style={{ color: l.level === "ERROR" ? TONE_COLOR.red : undefined }}>
            {l.text}
          </span>
        </div>
      ))}
    </div>
  );
}

// ─── Small parts ────────────────────────────────────────────────────────────

/** Reads "3m 12s" or "40s" as seconds. */
const seconds = (t: string) => t.split(" ").reduce((sum, p) => sum + parseInt(p) * (p.endsWith("m") ? 60 : 1), 0);

function ApprovalCard({ approval: a, onDecide }: { approval: Approval; onDecide: Decide }) {
  return (
    <div className="cc-thumb" data-warn="">
      <div className="flex items-center gap-2">
        <span className="text-[13px] font-medium">
          {node(a.server).name}.{a.tool}
        </span>
        <span className="ml-auto text-[11px] tabular-nums cc-faint">#{a.id}</span>
      </div>
      <ol className="cc-timeline mt-3">
        <li data-state="done">
          <span className="truncate">
            {node(a.agent).name} asked, acting for {a.user.split("@")[0]}
          </span>
          <span className="cc-faint">{a.waited} ago</span>
        </li>
        <li data-state="done">
          <span className="truncate">Posted to Slack in {a.channel}</span>
        </li>
        <li data-state="now">
          <span className="truncate">Waiting for {a.user.split("@")[0]} or an admin</span>
          <span style={{ color: TONE_COLOR.warn }}>{a.expires} left</span>
        </li>
      </ol>
      <div className="mt-2.5">
        <Bar value={seconds(a.waited) / (seconds(a.waited) + seconds(a.expires))} tone="warn" />
      </div>
      <pre className="mt-3 overflow-x-auto rounded-lg px-3 py-2 font-mono text-[10.5px]" style={{ background: "var(--cc-code)" }}>
        {a.input}
      </pre>
      <div className="mt-3.5 flex items-center gap-2">
        <button onClick={() => onDecide(a, "approved")} className="cc-btn">
          Approve
        </button>
        <button onClick={() => onDecide(a, "rejected")} className="cc-btn-ghost">
          Reject
        </button>
        <span className="ml-auto text-[11px] cc-faint">trace {a.trace}</span>
      </div>
    </div>
  );
}

function TaskRow({ task }: { task: Task }) {
  const tone = TASK_TONE[task.status];
  return (
    <div className="flex items-start gap-3 rounded-xl px-2.5 py-2 transition-colors hover:bg-[var(--cc-hover)]">
      <span className="mt-[5px]">
        <Dot tone={tone} pulse={task.status === "running"} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px] font-medium">{task.title}</div>
        <div className="truncate text-[11px] cc-muted">
          {task.source}, {task.actor === "agent" ? "as the agent" : `for ${task.actor}`}
        </div>
        <div className="truncate text-[11px] cc-faint">{task.step}</div>
      </div>
      <div className="shrink-0 text-right">
        <div className="text-[11px]" style={{ color: TONE_COLOR[tone] }}>
          {TASK_LABEL[task.status]}
        </div>
        <div className="text-[11px] tabular-nums cc-faint">{task.age}</div>
      </div>
    </div>
  );
}

const EFFECT_TONE: Record<Effect, Tone> = { allow: "ok", approve: "warn", deny: "red" };

function AccessTable({ rows, onSelect }: { rows: { who: string; id: string; tools: string; effect: Effect }[]; onSelect: (id: string) => void }) {
  if (!rows.length) return <div className="text-[12px] cc-faint">No rules.</div>;
  return (
    <div className="flex flex-col">
      {rows.map((r, i) => (
        <button key={i} onClick={() => onSelect(r.id)} className="flex items-center gap-2 border-b py-2 text-left text-[12px] last:border-0" style={{ borderColor: "var(--cc-line)" }}>
          <span className="w-[42%] shrink-0 truncate font-medium">{r.who}</span>
          <span className="min-w-0 flex-1 truncate text-[11.5px] cc-muted">{r.tools}</span>
          <span className="w-14 shrink-0 text-right text-[11.5px] font-medium" style={{ color: TONE_COLOR[EFFECT_TONE[r.effect]] }}>
            {r.effect}
          </span>
        </button>
      ))}
    </div>
  );
}

function AuditList({ feed, filter, onSelect }: { feed: Feed; filter: (e: FeedEvent) => boolean; onSelect: (id: string) => void }) {
  const events = useFeed(feed, 8, filter);
  if (!events.length) return <div className="text-[12px] cc-faint">Waiting for calls</div>;
  return (
    <div className="flex flex-col text-[11.5px]">
      {events.map((e) => (
        <button key={e.id} onClick={() => onSelect(NODES.has(e.actor) ? e.actor : e.node)} className="cc-log-in flex items-center gap-3 py-1 text-left">
          <span className="font-mono text-[10.5px] tabular-nums cc-faint">{clock(e.time)}</span>
          <span className="w-[118px] shrink-0 truncate font-medium">{NODES.get(e.actor)?.name ?? e.actor}</span>
          <span className="min-w-0 flex-1 truncate cc-muted">{e.action}</span>
          <span className="shrink-0 font-medium" style={{ color: TONE_COLOR[e.tone] }}>
            {e.result}
          </span>
        </button>
      ))}
    </div>
  );
}

function NodeLinks({ ids, onSelect, empty }: { ids: string[]; onSelect: (id: string) => void; empty?: string }) {
  if (!ids.length) return <div className="text-[12px] cc-faint">{empty}</div>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {ids.map((id) => {
        const n = node(id);
        return (
          <button key={id} onClick={() => onSelect(id)} className="cc-btn-ghost cc-btn-xs flex items-center gap-1.5">
            <span className="cc-muted">
              <Icon icon={n.icon} size={12} />
            </span>
            {n.name}
          </button>
        );
      })}
    </div>
  );
}



function Metric({ label, value, tone }: { label: string; value: string; tone?: Tone }) {
  return (
    <div className="rounded-[10px] px-3 py-2.5" style={{ background: "var(--cc-raised)", boxShadow: "inset 0 0 0 1px var(--cc-line)" }}>
      <div className="text-[15px] font-medium tabular-nums tracking-[-0.02em]" style={tone ? { color: TONE_COLOR[tone] } : undefined}>
        {value}
      </div>
      <div className="mt-0.5 text-[11px] cc-quiet">{label}</div>
    </div>
  );
}

function Bar({ value, tone }: { value: number; tone: Tone }) {
  const color = tone === "fg" ? "var(--cc-rep)" : TONE_COLOR[tone];
  return (
    <div className="h-[3px] w-full overflow-hidden rounded-full" style={{ background: "var(--cc-track)" }}>
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, value * 100)}%`, background: color }} />
    </div>
  );
}

// Each tone runs from a deeper shade at the start of the arc to a lighter one at its end.
const RING_COLORS: Record<"ok" | "warn" | "red", [string, string]> = { ok: ["#1fb85a", "#7af0a6"], warn: ["#e08a0b", "#fcd06a"], red: ["#e5484d", "#ff9a90"] };

/** A gauge with a gap at the bottom. The used arc glows in its tone, and a dot marks where it ends. Amber past 80%, red at the limit. */
function Ring({ value, size, label }: { value: number; size: number; label?: string }) {
  const id = useId();
  const tone = value >= 1 ? "red" : value > 0.8 ? "warn" : "ok";
  const [from, to] = RING_COLORS[tone];
  const stroke = size * 0.11;
  const r = (size - stroke) / 2;
  const c = size / 2;
  const deg = (px: number) => (px / r) * (180 / Math.PI);
  const START = 125;
  const SWEEP = 290;
  const used = SWEEP * Math.min(1, Math.max(0, value));
  const dotR = stroke * 0.34;
  // Round caps reach half a stroke past each end, so the gaps are measured from the cap.
  const space = deg(stroke / 2 + stroke * 0.5 + dotR);
  const dotAt = START + used + space;
  const trackFrom = dotAt + space;
  const pt = (a: number) => [c + r * Math.cos((a * Math.PI) / 180), c + r * Math.sin((a * Math.PI) / 180)];
  const arc = (a0: number, a1: number) => `M${pt(a0).join(" ")} A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${pt(a1).join(" ")}`;
  const [dx, dy] = pt(dotAt);
  const line = { fill: "none", strokeWidth: stroke, strokeLinecap: "round" as const };
  return (
    <span className="cc-ring" style={{ width: size, height: size, fontSize: Math.round(size * 0.28) }}>
      <svg width={size} height={size}>
        <defs>
          <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={0} y1={size} x2={size} y2={0}>
            <stop offset="0" stopColor={from} />
            <stop offset="1" stopColor={to} />
          </linearGradient>
        </defs>
        {trackFrom < START + SWEEP && <path d={arc(trackFrom, START + SWEEP)} stroke="var(--cc-ring-track)" {...line} />}
        {used > 0 && (
          <>
            <path d={arc(START, START + used)} stroke={`url(#${id})`} {...line} style={{ filter: `drop-shadow(0 0 ${size * 0.07}px color-mix(in srgb, ${from} 70%, transparent))` }} />
            {value < 1 && <circle cx={dx} cy={dy} r={dotR} fill="var(--cc-fg)" />}
          </>
        )}
      </svg>
      {label}
    </span>
  );
}

/** Small bars over time. A marked bar had trouble in that interval. */
function Histogram({ values, marks = [], labels }: { values: number[]; marks?: number[]; labels: [string, string] }) {
  const max = Math.max(...values, 1);
  return (
    <div>
      <div className="cc-hist">
        {values.map((v, i) => (
          <i key={i} data-mark={marks.includes(i) ? "" : undefined} style={{ height: `${Math.max(6, (v / max) * 100)}%` }} />
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[10.5px] cc-faint">
        <span>{labels[0]}</span>
        <span>{labels[1]}</span>
      </div>
    </div>
  );
}

/** Runs per hour over the last 12 hours. It is the same on every render. */
function runSeries(n: NodeDef) {
  const base = parseFloat(n.usage?.runs ?? "0");
  return Array.from({ length: 12 }, (_, i) => Math.round(base * (0.55 + (parseInt(hexId(`${n.id}${i}`).slice(0, 2), 16) / 255) * 0.7)));
}

/** One bar split by share, with a legend below. Shades stay neutral, since colour marks trouble only. */
function ShareBar({ parts }: { parts: { label: string; value: number }[] }) {
  const total = parts.reduce((sum, p) => sum + p.value, 0);
  const shade = (i: number) => `color-mix(in oklab, var(--cc-fg) ${[85, 50, 28, 14][i] ?? 10}%, transparent)`;
  return (
    <div>
      <div className="flex h-1.5 gap-[3px]">
        {parts.map((p, i) => (
          <i key={p.label} className="rounded-full" style={{ flex: p.value / total, background: shade(i) }} />
        ))}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1.5 text-[11.5px]">
        {parts.map((p, i) => (
          <span key={p.label} className="flex items-center gap-1.5">
            <i className="size-1.5 rounded-full" style={{ background: shade(i) }} />
            <span className="cc-muted">{p.label}</span>
            <span className="tabular-nums">{Math.round((p.value / total) * 100)}%</span>
          </span>
        ))}
      </div>
    </div>
  );
}
