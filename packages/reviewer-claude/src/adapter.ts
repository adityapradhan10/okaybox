// The Claude Code reviewer: `claude -p` in the PR's read-only checkout. See
// docs/internals/03_reviewers.md#claude-code.
import {
  detectCli,
  FINDINGS_SCHEMA,
  findCli,
  runReview,
  type FindCli,
  type ReviewerAdapter,
} from "@okaybox/reviewer-core";

import { outcome } from "./outcome.ts";
import type { StreamState } from "./stream.ts";
import { readLine } from "./stream.ts";

/**
 * `--restricted` and `--strict-mcp-config` keep the PR's own `.claude/settings.json` hooks and
 * `.mcp.json` servers from running on the viewer's machine, drop the command-running tools and
 * confine file reads to the checkout. stream-json streams tool calls for progress; its last line
 * is the same result `--output-format json` prints.
 */
export const CLAUDE_ARGS = [
  "-p",
  "--restricted",
  "--strict-mcp-config",
  "--tools",
  "Read,Grep,Glob",
  "--no-session-persistence",
  "--output-format",
  "stream-json",
  "--verbose",
  "--json-schema",
  JSON.stringify(FINDINGS_SCHEMA),
];

export interface ClaudeOptions {
  /** How to find the CLI. Tests point it at a fake one. */
  find?: FindCli;
  /** How long a review may run before it's stopped. */
  timeoutMs?: number;
}

/** Whether `claude auth status --json` says signed in. Only `loggedIn` is read: the rest names the account. */
function loggedIn(stdout: string): boolean {
  try {
    return (JSON.parse(stdout) as { loggedIn?: unknown }).loggedIn === true;
  } catch {
    return false;
  }
}

export function createClaudeReviewer(options: ClaudeOptions = {}): ReviewerAdapter {
  const find = options.find ?? findCli;
  const timeoutMs = options.timeoutMs ?? 20 * 60_000;
  return {
    id: "claude",
    label: "Claude Code",
    signInCommand: "claude auth login",
    installCommand: "npm install -g @anthropic-ai/claude-code",
    // `claude auth status --json` makes one HTTPS call, no model.
    detect: async () =>
      detectCli(
        await find("claude"),
        ["auth", "status", "--json"],
        (auth) => auth.code === 0 && loggedIn(auth.stdout),
      ),
    async run(input, signal, onProgress) {
      const cli = await find("claude");
      if (cli === null) {
        return {
          ok: false,
          error: { kind: "not_installed", message: "Claude Code isn't installed." },
        };
      }
      const state: StreamState = { rateLimited: false };
      const exit = await runReview(cli, {
        args: CLAUDE_ARGS,
        input,
        signal,
        timeoutMs,
        readLine: (line) => readLine(line, state, input.checkout),
        onProgress,
      });
      return outcome(exit, state, timeoutMs);
    },
  };
}
