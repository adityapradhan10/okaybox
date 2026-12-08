// Turns a finished `codex exec` process into findings or one failure. A run succeeds only when it
// exits 0 and its `-o` file holds the answer: a signed-out or stopped run leaves that file empty.
import {
  checkFindings,
  crashed,
  fail,
  interrupted,
  type CliExit,
  type FailureKind,
  type RunResult,
} from "@okaybox/reviewer-core";

import type { EventState } from "./events.ts";

const LABEL = "Codex";

/** Failures Codex reports in its error events or error output, checked in this order. */
const KNOWN: { kind: FailureKind; text: RegExp; message: string }[] = [
  {
    kind: "signed_out",
    text: /401 Unauthorized|not logged in|log ?in again|refresh token|token (has )?(expired|been revoked)/i,
    message: "Signed out of Codex. Run `codex login` in a terminal.",
  },
  {
    kind: "usage_limit",
    text: /usage limit|429 Too Many Requests|rate limit|quota/i,
    message: "Codex's usage limit is reached. Try again after it resets.",
  },
  {
    kind: "too_large",
    text: /context window|context_length_exceeded|maximum context length|input exceeds/i,
    message: "This PR is too large for Codex.",
  },
];

/** What a finished run left: Codex's error messages, and its `-o` file. */
export interface Finished extends EventState {
  /** The `-o` file's text, or null when it's missing. */
  output: string | null;
}

/** Error events and stderr are Codex's own; the model's text only reaches `output`, never searched. */
export function outcome(exit: CliExit, run: Finished, timeoutMs: number): RunResult {
  const early = interrupted(exit, LABEL, timeoutMs);
  if (early !== undefined) return early;
  const { errors, output } = run;
  const answer = output?.trim() ?? "";
  if (exit.code === 0 && answer !== "") return checkFindings(answer, LABEL, answer);
  const said = [...errors, exit.stderr].join("\n");
  const match = KNOWN.find((entry) => entry.text.test(said));
  if (match !== undefined) return fail(match.kind, match.message);
  if (exit.code === 0) {
    return fail("unreadable_output", "Codex finished without findings.", output ?? undefined);
  }
  return crashed(exit, LABEL, errors.at(-1) || exit.stderr);
}
