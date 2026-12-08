// What every adapter does with its CLI the same way: detect it, run it on a checkout with progress,
// and read its JSON-lines output.
import type { Detection, ReviewInput } from "./adapter.ts";
import type { Cli } from "./cli.ts";
import { readCli, runCli, type CliExit } from "./process.ts";

const DETECT_TIMEOUT_MS = 10_000;

/**
 * `--version`, then the CLI's own sign-in check (`authArgs`), which must not spend usage.
 * `signedIn` reads only what it needs from that check's exit and stdout.
 */
export async function detectCli(
  cli: Cli | null,
  authArgs: string[],
  signedIn: (auth: CliExit & { stdout: string }) => boolean,
): Promise<Detection> {
  if (cli === null) return { installed: false, signedIn: false };
  const call = { file: cli.file, env: cli.env, timeoutMs: DETECT_TIMEOUT_MS };
  const version = await readCli({ ...call, args: ["--version"] });
  if (version.code !== 0) return { installed: false, signedIn: false };
  const auth = await readCli({ ...call, args: authArgs });
  const number = /\d+\.\d+\.\d+/.exec(version.stdout)?.[0];
  return {
    installed: true,
    signedIn: signedIn(auth),
    ...(number === undefined ? {} : { version: number }),
  };
}

export interface ReviewRun {
  args: string[];
  input: ReviewInput;
  signal: AbortSignal;
  timeoutMs: number;
  /** Reads one stdout line; returns what the reviewer is now doing, if that changed. */
  readLine: (line: string) => string | undefined;
  onProgress: (activity: string) => void;
}

/** Runs a reviewer CLI in the checkout with the prompt on stdin, passing its progress on. */
export function runReview(cli: Cli, run: ReviewRun): Promise<CliExit> {
  return runCli({
    file: cli.file,
    args: run.args,
    env: cli.env,
    cwd: run.input.checkout,
    input: run.input.prompt,
    signal: run.signal,
    timeoutMs: run.timeoutMs,
    onLine: (line) => {
      const activity = run.readLine(line);
      if (activity !== undefined) run.onProgress(activity);
    },
  });
}

/** One line of JSON-lines output as an object, or null when it isn't one. */
export function jsonLine(line: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(line);
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
