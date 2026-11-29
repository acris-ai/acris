// Finds the Docker bridge address on Linux, so agent containers on this machine can reach the server.
import { execFile } from "node:child_process";
import { isIPv4 } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

const exec = promisify(execFile);

/**
 * Containers call the host at host.docker.internal. Docker Engine on Linux routes that name to the
 * docker0 bridge IP, so the server listens there too. Docker Desktop and OrbStack route it to 127.0.0.1.
 */
export async function dockerBridgeIp(): Promise<string | undefined> {
  if (process.platform !== "linux") return undefined;
  const inspect = ["network", "inspect", "bridge", "--format", "{{range .IPAM.Config}}{{.Gateway}}{{end}}"];
  // Docker can start after the server, so the lookup repeats until Docker answers.
  while (true) {
    const ip = await exec("docker", inspect).then(
      ({ stdout }) => stdout.trim(),
      () => undefined,
    );
    if (ip !== undefined) return isIPv4(ip) ? ip : undefined;
    await sleep(5000, undefined, { ref: false });
  }
}
