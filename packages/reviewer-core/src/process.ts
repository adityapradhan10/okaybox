// Runs a reviewer CLI as one child process: argument array, no shell, prompt on stdin, stdout read
// line by line. Stopping kills only the PID this call started: SIGTERM, then SIGKILL if it lingers.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createInterface } from "node:readline";

/** Environment for a child process. */
export type Env = Record<string, string | undefined>;

export interface CliCall {
  file: string;
  args: string[];
  env: Env;
  cwd?: string;
  /** Written to stdin, which is then closed. */
  input?: string;
  /** Keeps stdin open until this returns true for a stdout line. */
  endInputOn?: (line: string) => boolean;
  /** Aborting it stops the process ("stopped"). */
  signal?: AbortSignal;
  /** The process is stopped after this long ("timed_out"). */
  timeoutMs: number;
  /** Each stdout line as it arrives. */
  onLine?: (line: string) => void;
  /** How long a stopped process gets to exit before SIGKILL. */
  killGraceMs?: number;
  /** Start it in its own session, away from any terminal okaybox was started from. */
  detached?: boolean;
}

export interface CliExit {
  /** Null when the process didn't start or was killed by a signal. */
  code: number | null;
  /** The end of stderr, for diagnostics. */
  stderr: string;
  /** Why the process couldn't start, such as `ENOENT`. */
  startError?: string;
  /** Set when okaybox stopped the process. */
  stopped?: "stopped" | "timed_out";
}

const STDERR_TAIL = 16_000;

/** Keeps the last `STDERR_TAIL` characters of a stream. */
function tail(stream: NodeJS.ReadableStream | null): () => string {
  let text = "";
  stream?.setEncoding("utf8");
  stream?.on("data", (chunk: string) => {
    text = (text + chunk).slice(-STDERR_TAIL);
  });
  return () => text;
}

const errorCode = (error: Error) =>
  (error as NodeJS.ErrnoException).code ?? error.name ?? "spawn failed";

export function runCli(call: CliCall): Promise<CliExit> {
  const timeout = AbortSignal.timeout(call.timeoutMs);
  const stop = AbortSignal.any(call.signal ? [call.signal, timeout] : [timeout]);
  const stoppedBy = () => (call.signal?.aborted ? "stopped" : "timed_out");
  if (stop.aborted) return Promise.resolve({ code: null, stderr: "", stopped: stoppedBy() });
  // Node reports a missing working directory as the CLI missing (ENOENT), so check it first.
  if (call.cwd !== undefined && !existsSync(call.cwd)) {
    return Promise.resolve({
      code: null,
      stderr: "",
      startError: "its working directory is missing",
    });
  }

  const child = spawn(call.file, call.args, {
    cwd: call.cwd,
    env: call.env,
    stdio: ["pipe", "pipe", "pipe"],
    detached: call.detached ?? false,
  });
  const stderr = tail(child.stderr);
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  lines.on("line", (line) => {
    call.onLine?.(line);
    if (call.endInputOn?.(line)) child.stdin.end();
  });
  // A CLI that exits before reading its prompt closes the pipe; that's not our error to throw.
  child.stdin.on("error", () => {});
  child.stdin.write(call.input ?? "");
  if (call.endInputOn === undefined) child.stdin.end();

  let killTimer: NodeJS.Timeout | undefined;
  let stopped: CliExit["stopped"];
  const onStop = () => {
    stopped = stoppedBy();
    child.kill("SIGTERM");
    killTimer = setTimeout(() => child.kill("SIGKILL"), call.killGraceMs ?? 5_000);
  };
  stop.addEventListener("abort", onStop, { once: true });

  return new Promise((resolve) => {
    const finish = (exit: Omit<CliExit, "stderr" | "stopped">) => {
      stop.removeEventListener("abort", onStop);
      clearTimeout(killTimer);
      resolve({ ...exit, stderr: stderr(), ...(stopped ? { stopped } : {}) });
    };
    child.once("error", (error) => finish({ code: null, startError: errorCode(error) }));
    // "close" waits for stdout to drain, so every line has been read.
    child.once("close", (code) => finish({ code }));
  });
}

/** Runs a short command, such as `--version`, and returns its whole stdout. */
export async function readCli(
  call: Pick<CliCall, "file" | "args" | "env" | "timeoutMs" | "cwd" | "detached">,
): Promise<CliExit & { stdout: string }> {
  const out: string[] = [];
  const exit = await runCli({ ...call, onLine: (line) => out.push(line) });
  return { ...exit, stdout: out.join("\n") };
}
