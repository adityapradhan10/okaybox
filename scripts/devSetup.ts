// What `pnpm dev` decides before it starts anything: its flags, the renderer's port, and whether
// this machine will stop Electron's sandbox. Kept apart from scripts/dev.ts so it can be tested.
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import { parseArgs } from "node:util";

/** The renderer's usual port. A second checkout running dev at once takes the next free one. */
export const BASE_PORT = 5733;

export interface DevOptions {
  /** Electron without Chromium's sandbox. Dev-only and opt-in; never set in a packaged build. */
  noSandbox: boolean;
}

/** Throws on a flag it doesn't know, so a typo never starts the app without the sandbox's notice. */
export function parseDevArgs(argv: string[]): DevOptions {
  const { values } = parseArgs({
    args: argv,
    options: { "no-sandbox": { type: "boolean", default: false } },
  });
  return { noSandbox: values["no-sandbox"] };
}

/** Whether something already listens on `port`, probed the way Vite binds it. */
function portTaken(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(true));
    server.listen(port, "localhost", () => server.close(() => resolve(false)));
  });
}

/** The first free port from `start`, trying `tries` ports. */
export async function freePort(start: number, tries = 20): Promise<number> {
  for (let port = start; port < start + tries; port++) {
    if (!(await portTaken(port))) return port;
  }
  throw new Error(`No free port from ${start} to ${start + tries - 1}`);
}

/**
 * The dev run's number: 1 on the usual port, 2 on the next, and so on. Each number keeps its own
 * dev data folder, because two apps can't share one (it holds the single-instance lock and the
 * checkouts).
 */
export function devInstance(port: number): number {
  return port - BASE_PORT + 1;
}

const USERNS_RESTRICTION = "/proc/sys/kernel/apparmor_restrict_unprivileged_userns";

const readSetting = (file: string) => readFileSync(file, "utf8");

/**
 * Whether Electron's sandbox will abort at launch here: Linux restricting unprivileged user
 * namespaces (Ubuntu 24.04 and later by default), which an unpackaged Electron needs.
 */
export function sandboxBlocked(platform: string, read = readSetting): boolean {
  if (platform !== "linux") return false;
  try {
    return read(USERNS_RESTRICTION).trim() === "1";
  } catch {
    return false;
  }
}

/**
 * Stops a child started with `detached: true` and everything in its process group: pnpm may be gone
 * while what it started (Vite, Electron) still runs.
 */
export function stopGroup(
  pid: number | undefined,
  kill: (pid: number, signal: NodeJS.Signals) => void = process.kill,
): void {
  if (pid === undefined) return;
  try {
    kill(-pid, "SIGTERM");
  } catch {
    // The group is already gone.
  }
}
