// Starts a checkout's built app for the app benchmark, with a DevTools connection to its window,
// and stops it again. It only ever stops the process it started.
import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { createInterface } from "node:readline";
import type { Readable } from "node:stream";
import { setTimeout as sleep } from "node:timers/promises";

import { connect, type Cdp } from "./cdp.ts";

export interface Checkout {
  name: "base" | "head";
  /** The checkout's folder. */
  root: string;
  electron: string;
  app: string;
}

/** A checkout whose app was built with `pnpm build`, run with its own Electron. */
export function checkoutAt(name: Checkout["name"], root: string): Checkout {
  const app = path.join(root, "apps/desktop");
  const electron = createRequire(path.join(app, "package.json"))("electron") as string;
  return { name, root, electron, app };
}

/** The first capture of `pattern` in a line of `stream`. The rest of the stream is still read. */
function lineMatching(stream: Readable, pattern: RegExp): Promise<string> {
  return new Promise((resolve, reject) => {
    const lines = createInterface({ input: stream });
    lines.on("line", (line) => {
      const found = pattern.exec(line)?.[1];
      if (found) resolve(found);
    });
    lines.on("close", () => reject(new Error(`The app exited before printing ${pattern}`)));
  });
}

/** The window's DevTools address, once the window exists. */
async function pageUrl(browserUrl: string): Promise<string> {
  const list = new URL("/json/list", browserUrl.replace(/^ws:/, "http:"));
  for (let tries = 0; tries < 400; tries++) {
    const targets = (await (await fetch(list)).json()) as {
      type: string;
      webSocketDebuggerUrl: string;
    }[];
    const page = targets.find((target) => target.type === "page");
    if (page) return page.webSocketDebuggerUrl;
    await sleep(25);
  }
  throw new Error("The app opened no window");
}

export interface Running {
  /** Epoch ms, just before the process was spawned. */
  spawnedAt: number;
  /** Epoch ms of main's `ready-to-show`, when the window is shown. */
  readyToShow: Promise<number>;
  page: Cdp;
  stop(): Promise<void>;
}

export interface LaunchOptions {
  userData: string;
  /** Where the stub `gh` is. */
  bin: string;
  /** For machines that can't run Chromium's sandbox; numbers are then not comparable. */
  noSandbox: boolean;
}

/** SIGTERM quits the way closing the window does, so Chromium writes its caches. */
async function stop(child: ChildProcess, exited: Promise<unknown>): Promise<void> {
  child.kill("SIGTERM");
  const timer = setTimeout(() => child.kill("SIGKILL"), 10_000);
  await exited;
  clearTimeout(timer);
}

export async function launch(checkout: Checkout, options: LaunchOptions): Promise<Running> {
  const args = [checkout.app, `--user-data-dir=${options.userData}`, "--remote-debugging-port=0"];
  // xvfb-run is X11. Without this, Electron picks Wayland whenever a Wayland desktop is running.
  args.push("--ozone-platform=x11", ...(options.noSandbox ? ["--no-sandbox"] : []));
  const env = {
    ...process.env,
    WAYLAND_DISPLAY: "",
    OKAYBOX_PERF: "1",
    OKAYBOX_OFFLINE: "1",
    PATH: [options.bin, process.env.PATH].join(path.delimiter),
  };
  const spawnedAt = performance.timeOrigin + performance.now();
  const child = spawn(checkout.electron, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  const exited = new Promise((resolve) => child.once("exit", resolve));
  const readyToShow = lineMatching(child.stdout, /^okaybox-perf ready-to-show (\S+)/).then(Number);
  readyToShow.catch(() => undefined);
  try {
    const browserUrl = await lineMatching(child.stderr, /DevTools listening on (ws:\S+)/);
    const page = await connect(await pageUrl(browserUrl));
    return { spawnedAt, readyToShow, page, stop: () => stop(child, exited).then(page.close) };
  } catch (error) {
    await stop(child, exited);
    throw error;
  }
}
