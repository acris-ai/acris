// The app's own settings for this user: the last workspace and the server token.
// They live outside the workspace, because the workspace's files are shared with the team.
import { app } from "electron";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

type Settings = { workspace?: string; serverToken?: string };

/**
 * userData is Electron's per-user folder for this app: ~/Library/Application Support/<app> on macOS,
 * %APPDATA%\<app> on Windows and ~/.config/<app> on Linux.
 */
const settingsPath = () => join(app.getPath("userData"), "settings.json");

/** The saved settings. A missing or broken file reads as no settings, so the app starts with the folder picker. */
export function readSettings(): Settings {
  try {
    return JSON.parse(readFileSync(settingsPath(), "utf8")) as Settings;
  } catch {
    return {};
  }
}

export function writeSettings(settings: Settings) {
  mkdirSync(dirname(settingsPath()), { recursive: true });
  // Only this user can read the file, because it can hold the server token.
  writeFileSync(settingsPath(), JSON.stringify(settings, null, 2), { mode: 0o600 });
}

/** The CLI library reads the token from this variable, the same way the acris command does. */
export function useServerToken(token: string | undefined) {
  if (token) process.env.ACRIS_SERVER_TOKEN = token;
  else delete process.env.ACRIS_SERVER_TOKEN;
}
