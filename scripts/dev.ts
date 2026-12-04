// Dev runner: starts the renderer's Vite dev server on a free port, builds the main process,
// then launches Electron pointed at the dev server. Ctrl+C stops everything.
// usage: pnpm dev [--no-sandbox]
import { spawn, type ChildProcess } from "node:child_process";

import {
  BASE_PORT,
  devInstance,
  freePort,
  parseDevArgs,
  sandboxBlocked,
  stopGroup,
} from "./devSetup.ts";

const options = parseDevArgs(process.argv.slice(2));
const port = await freePort(BASE_PORT);
const instance = devInstance(port);
const url = `http://localhost:${port}`;
const children: ChildProcess[] = [];

function run(cmd: string, args: string[], env: Record<string, string> = {}): ChildProcess {
  // Its own process group, so stopping it stops what pnpm started too (Vite, Electron).
  const childEnv = { ...process.env, ...env };
  const child = spawn(cmd, args, { stdio: "inherit", env: childEnv, detached: true });
  children.push(child);
  return child;
}

function stopAll(code = 0): never {
  for (const c of children) stopGroup(c.pid);
  process.exit(code);
}
process.on("SIGINT", () => stopAll());
process.on("SIGTERM", () => stopAll());

async function waitFor(target: string, timeoutMs: number): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await fetch(target);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  throw new Error(`Timed out waiting for ${target}`);
}

function exitOf(child: ChildProcess): Promise<number> {
  return new Promise((resolve) => child.on("exit", (code) => resolve(code ?? 1)));
}

const vite = run("pnpm", ["--filter", "@okaybox/web", "dev", "--port", String(port)]);
void exitOf(vite).then((code) => stopAll(code || 1));
// --no-clean: the build's clean would delete apps/desktop/dist, and with it the built renderer that
// `pnpm start` loads. Dev overwrites main.cjs and preload.cjs alone.
const build = run("pnpm", ["--filter", "@okaybox/desktop", "exec", "tsdown", "--no-clean"]);
try {
  if ((await exitOf(build)) !== 0) throw new Error("desktop build failed");
  await waitFor(url, 30_000);
} catch (error) {
  console.error(`pnpm dev: ${(error as Error).message}`);
  stopAll(1);
}

const data = instance === 1 ? "okaybox-dev" : `okaybox-dev-${instance}`;
console.log(`pnpm dev: renderer on ${url}, data in ${data}`);
if (options.noSandbox) {
  console.warn(
    "pnpm dev: --no-sandbox: Chromium's sandbox is off for this dev run, so the renderer is less " +
      "isolated than in the app users get.",
  );
} else if (sandboxBlocked(process.platform)) {
  console.warn(
    "pnpm dev: this machine restricts user namespaces, so Electron's sandbox may abort at launch. " +
      "If it does, run `pnpm dev --no-sandbox` (dev only, less isolated).",
  );
}

const electron = run(
  "pnpm",
  [
    "--filter",
    "@okaybox/desktop",
    "exec",
    "electron",
    ".",
    ...(options.noSandbox ? ["--no-sandbox"] : []),
  ],
  { OKAYBOX_DEV_SERVER_URL: url, OKAYBOX_DEV_INSTANCE: String(instance) },
);
void exitOf(electron).then((code) => stopAll(code));
