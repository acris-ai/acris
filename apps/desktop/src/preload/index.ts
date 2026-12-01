// The only bridge between the sandboxed window and the main process. The window gets these few calls as window.acris.
import { contextBridge, ipcRenderer } from "electron";

window.addEventListener("DOMContentLoaded", () => {
  document.documentElement.classList.add("electron", process.platform === "darwin" ? "mac" : "other");
});

// The window's calls into the main process. Agent work goes through acris://local, which that process answers too.
const bridge = {
  platform: process.platform,
  /** Where the New agent dialog creates agents. */
  agentsFolder: (): Promise<string> => ipcRenderer.invoke("acris:agents-folder"),
  setAgentsFolder: (path: string): Promise<string> => ipcRenderer.invoke("acris:set-agents-folder", path),
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke("acris:pick-folder"),
  openPath: (path: string): Promise<string> => ipcRenderer.invoke("acris:open-path", path),
  openInEditor: (path: string): Promise<boolean> => ipcRenderer.invoke("acris:open-in-editor", path),
  /** Opens the Docker app. Resolves false when it cannot, so the caller shows the command instead. */
  startDocker: (): Promise<boolean> => ipcRenderer.invoke("acris:start-docker"),
  /** True when this user saved a token for the team's Acris server. The token itself never reaches the window. */
  hasServerToken: (): Promise<boolean> => ipcRenderer.invoke("acris:server-token"),
  setServerToken: (token: string | null): Promise<void> => ipcRenderer.invoke("acris:set-server-token", token),
};

export type AcrisBridge = typeof bridge;
contextBridge.exposeInMainWorld("acris", bridge);
