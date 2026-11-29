// Paths to the files that ship inside this package. Code runs from src/ in the repository and from dist/
// once published, and both sit one level below the package folder.
import { join } from "node:path";

export const PACKAGE_DIR = join(import.meta.dirname, "..");
const TEMPLATES = join(PACKAGE_DIR, "templates");

/** The commented default acris.yaml. */
export const CONFIG_TEMPLATE = join(TEMPLATES, "acris.yaml");
/** The files a new agent starts with. */
export const AGENT_FILES = join(TEMPLATES, "agent-ts", "files");
/** The files a new workspace starts with, such as its .gitignore. */
export const WORKSPACE_FILES = join(TEMPLATES, "agent-ts", "workspace");
/** The build recipe for every TypeScript agent. It lives here, not in the agent folder. */
export const DOCKERFILE = join(TEMPLATES, "agent-ts", "Dockerfile");
