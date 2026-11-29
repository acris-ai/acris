// On/off flags kept in browser storage, such as whether the command center shows the demo.
// Storage can be missing or blocked. A flag then reads as off, and a change lasts until the page closes.

export function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export function writeFlag(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    // Nothing to do. The flag keeps its value in the page's state.
  }
}
