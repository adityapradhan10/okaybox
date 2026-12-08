// The failures every adapter reads the same way: a run that was stopped, timed out or never
// started, a crash, and output that doesn't fit the schema. Each adapter adds its CLI's own
// signed-out, usage-limit and too-large messages.
import type { FailureKind, RunResult } from "./adapter.ts";
import type { CliExit } from "./process.ts";
import { parseFindings } from "./schema.ts";

/** A run that ended without findings. */
export type FailedRun = Extract<RunResult, { ok: false }>;

export function fail(kind: FailureKind, message: string, output?: string): FailedRun {
  return { ok: false, error: { kind, message, ...(output ? { output } : {}) } };
}

/** A run that never got to finish: stopped, timed out, or never started. */
export function interrupted(
  exit: CliExit,
  label: string,
  timeoutMs: number,
): FailedRun | undefined {
  if (exit.stopped === "stopped") return fail("stopped", "Stopped.");
  if (exit.stopped === "timed_out") {
    return fail("timed_out", `${label} took longer than ${Math.round(timeoutMs / 60_000)} min.`);
  }
  if (exit.startError === undefined) return undefined;
  return exit.startError === "ENOENT"
    ? fail("not_installed", `${label} isn't installed.`)
    : fail("crashed", `${label} couldn't start: ${exit.startError}.`);
}

/** The reviewer's answer checked against the schema; `raw` is kept when it doesn't fit. */
export function checkFindings(output: unknown, label: string, raw: string): RunResult {
  const parsed = parseFindings(output);
  if (parsed.ok) return parsed;
  return fail(
    "unreadable_output",
    `${label}'s output doesn't fit the findings schema: ${parsed.error}`,
    raw,
  );
}

/** A crash, named by the last line of `said`, with the error output kept. */
export function crashed(exit: CliExit, label: string, said: string): FailedRun {
  const line = said.trim().split("\n").at(-1) ?? "";
  let message = `${label} failed: ${line}`;
  if (line === "") {
    message =
      exit.code === null ? `${label} was killed.` : `${label} exited with code ${exit.code}.`;
  }
  return fail("crashed", message, exit.stderr || undefined);
}
