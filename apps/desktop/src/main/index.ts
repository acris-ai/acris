// The Electron main process. It opens the window, answers the acris:// API and handles the window's IPC calls.
import { openWorkspace, type AgentService } from "@acrisai/cli";
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, protocol, shell } from "electron";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import icon from "../../resources/icon.png?asset";
import { createLocalApi } from "./local-api";
import { readSettings, useServerToken, writeSettings } from "./settings";

const here = dirname(fileURLToPath(import.meta.url));

// --- the workspace ------------------------------------------------------------------

let service: AgentService | undefined;

/** Opens the workspace in this process. The app drives Docker through the CLI library. */
async function openFolder(workspace: string) {
  const next = openWorkspace(workspace);
  await service?.store.close();
  service = next;
}

// The window calls acris://local/api/..., which this process answers. No port is opened.
protocol.registerSchemesAsPrivileged([
  { scheme: "acris", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

function serveLocalApi() {
  const api = createLocalApi({
    service: () => {
      if (!service) throw new Error("Pick a workspace folder first.");
      return service;
    },
    version: app.getVersion(),
  });
  protocol.handle("acris", (request) => api.fetch(request));
}

// --- window and IPC -------------------------------------------------------------------

function createWindow() {
  const isMac = process.platform === "darwin";
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 900,
    minHeight: 560,
    show: false,
    icon,
    titleBarStyle: isMac ? "hidden" : undefined,
    frame: isMac ? undefined : false,
    transparent: isMac,
    backgroundColor: isMac ? "#00000000" : nativeTheme.shouldUseDarkColors ? "#171717" : "#ffffff",
    vibrancy: isMac ? "under-window" : undefined,
    visualEffectState: "active",
    trafficLightPosition: isMac ? { x: 16, y: 16 } : undefined,
    webPreferences: {
      preload: join(here, "../preload/index.cjs"),
      contextIsolation: true,
      sandbox: true,
    },
  });
  win.once("ready-to-show", () => win.show());
  // External links open in the system browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    void shell.openExternal(url);
    return { action: "deny" };
  });
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void win.loadFile(join(here, "../renderer/index.html"));
}

/** Editor apps to try on macOS, in this order. */
const EDITOR_APPS = ["Cursor", "Visual Studio Code", "Zed", "Windsurf", "WebStorm", "Sublime Text"];

function succeeds(cmd: string, args: string[]): Promise<boolean> {
  return new Promise((done) => {
    const child = spawn(cmd, args, { stdio: "ignore", env: process.env });
    child.on("error", () => done(false));
    child.on("exit", (code) => done(code === 0));
  });
}

/** The calls the renderer can make into this process. preload/index.ts exposes them as window.acris. */
function registerIpc() {
  ipcMain.handle("acris:workspace", () => readSettings().workspace ?? null);

  ipcMain.handle("acris:set-workspace", async (_e, path: string) => {
    const workspace = resolve(path.replace(/^~/, homedir()));
    mkdirSync(workspace, { recursive: true });
    writeSettings({ ...readSettings(), workspace });
    await openFolder(workspace);
    return workspace;
  });

  ipcMain.handle("acris:server-token", () => !!readSettings().serverToken);
  ipcMain.handle("acris:set-server-token", (_e, token: string | null) => {
    const serverToken = token?.trim() || undefined;
    writeSettings({ ...readSettings(), serverToken });
    useServerToken(serverToken);
  });

  ipcMain.handle("acris:pick-folder", async () => {
    const result = await dialog.showOpenDialog({ properties: ["openDirectory", "createDirectory"] });
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });

  ipcMain.handle("acris:open-path", (_e, path: string) => shell.openPath(path));

  // On macOS, editors are opened as apps, because their shell commands are often not installed.
  // The system default app is the last resort, and for a folder that is Finder.
  ipcMain.handle("acris:open-in-editor", async (_e, path: string) => {
    if (process.platform === "darwin") {
      for (const editor of EDITOR_APPS) if (await succeeds("open", ["-a", editor, path])) return true;
    }
    for (const cmd of ["cursor", "code"]) if (await succeeds(cmd, [path])) return true;
    return (await shell.openPath(path)) === "";
  });

  // On macOS, Docker comes from the Docker Desktop or OrbStack app. Elsewhere it runs as a system service.
  ipcMain.handle("acris:start-docker", async () => {
    if (process.platform !== "darwin") return false;
    const found = ["/Applications/Docker.app", "/Applications/OrbStack.app"].find((path) => existsSync(path));
    return found ? (await shell.openPath(found)) === "" : false;
  });
}

app.whenReady().then(async () => {
  // macOS takes the Dock icon from the app bundle, so an unpackaged app shows Electron's icon without this.
  app.dock?.setIcon(icon);
  registerIpc();
  serveLocalApi();
  const { workspace, serverToken } = readSettings();
  // A token in the environment wins, as it does for the acris command.
  if (!process.env.ACRIS_SERVER_TOKEN) useServerToken(serverToken);
  // A deleted workspace is forgotten, so the window starts with the folder picker.
  if (workspace && !existsSync(workspace)) writeSettings({ ...readSettings(), workspace: undefined });
  else if (workspace) await openFolder(workspace);
  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("will-quit", () => void service?.store.close());
