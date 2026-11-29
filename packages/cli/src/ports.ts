// Checks host ports before an agent container is published on one.
import { connect, createServer } from "node:net";

/**
 * True when nothing listens on the port on this machine. The connect check catches a server on 0.0.0.0,
 * which macOS lets a new 127.0.0.1 listener share.
 */
export async function isPortFree(port: number): Promise<boolean> {
  const bound = await new Promise<boolean>((resolve) => {
    const server = createServer()
      .once("error", () => resolve(false))
      .listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
  if (!bound) return false;
  return new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1")
      .once("connect", () => {
        socket.destroy();
        resolve(false);
      })
      .once("error", () => resolve(true));
  });
}
