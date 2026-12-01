// Acris keeps everything that belongs to this computer in one folder: the user's acris.yaml, the database
// of agents, versions and deployments, and the empty folder that image builds use.
import { homedir } from "node:os";
import { join, resolve } from "node:path";

/** ACRIS_HOME, or ~/.acris. Tests set ACRIS_HOME so they never touch the user's own data. */
export function acrisHome(): string {
  return resolve(process.env.ACRIS_HOME || join(homedir(), ".acris"));
}
