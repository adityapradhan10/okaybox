// Turns a finished `claude -p` process into findings or one failure. A run succeeds only when the
// exit code, `is_error` and `structured_output` all say so: `subtype` says "success" on failed
// runs too (a signed-out run, for one), so it's never read.
import {
  checkFindings,
  crashed,
  fail,
  interrupted,
  type CliExit,
  type FailureKind,
  type RunResult,
} from "@okaybox/reviewer-core";

import type { ResultEvent, StreamState } from "./stream.ts";

const LABEL = "Claude Code";

/** Failures Claude Code reports in its result text or error output, checked in this order. */
const KNOWN: { kind: FailureKind; status: number[]; text: RegExp; message: string }[] = [
  {
    kind: "signed_out",
    status: [401],
    text: /not logged in|\/login|invalid api key|oauth token has (expired|been revoked)/i,
    message: "Signed out of Claude Code. Run `claude auth login` in a terminal.",
  },
  {
    kind: "usage_limit",
    status: [429],
    text: /usage limit|hit your limit|limit reached|rate limit/i,
    message: "Claude Code's usage limit is reached. Try again after it resets.",
  },
  {
    kind: "too_large",
    status: [413],
    text: /prompt is too long|request too large|context (length|window)/i,
    message: "This PR is too large for Claude Code.",
  },
];

function known(result: ResultEvent | undefined, stderr: string, rateLimited: boolean) {
  const text = `${typeof result?.result === "string" ? result.result : ""}\n${stderr}`;
  const status = result?.api_error_status;
  const match = KNOWN.find(
    (entry) =>
      entry.text.test(text) || (typeof status === "number" && entry.status.includes(status)),
  );
  if (match !== undefined) return match;
  return rateLimited ? KNOWN.find((entry) => entry.kind === "usage_limit") : undefined;
}

function succeeded(exit: CliExit, result: ResultEvent | undefined): boolean {
  return exit.code === 0 && result?.is_error === false && result.structured_output !== undefined;
}

/** A clean finish: findings, or the model's text when it gave none. That text isn't searched for errors. */
function finished(exit: CliExit, result: ResultEvent | undefined): RunResult | undefined {
  if (succeeded(exit, result)) {
    const output = result?.structured_output;
    return checkFindings(output, LABEL, JSON.stringify(output, null, 2));
  }
  if (result === undefined || result.is_error === true || exit.code !== 0) return undefined;
  return fail(
    "unreadable_output",
    "Claude Code finished without findings in the schema.",
    typeof result.result === "string" ? result.result : JSON.stringify(result),
  );
}

export function outcome(exit: CliExit, state: StreamState, timeoutMs: number): RunResult {
  const { result } = state;
  const done = interrupted(exit, LABEL, timeoutMs) ?? finished(exit, result);
  if (done !== undefined) return done;
  const match = known(result, exit.stderr, state.rateLimited);
  if (match !== undefined) return fail(match.kind, match.message);
  const said = typeof result?.result === "string" ? result.result : "";
  return crashed(exit, LABEL, said || exit.stderr);
}
