// Whether Codex's read-only sandbox can run a command on this machine. When it can't, a review still
// runs, but Codex sees only the diff in the prompt. See docs/internals/03_reviewers.md#codex.
import { readCli, type Cli, type CliExit, type ReviewerLimit } from "@okaybox/reviewer-core";
import { tmpdir } from "node:os";

/**
 * `codex sandbox` runs one command in the sandbox a review gets. It's local: no model, no network,
 * and it changes nothing. `exit 0` reads nothing, so the probe needs no path.
 */
export const PROBE_ARGS = [
  "sandbox",
  "-c",
  'sandbox_mode="read-only"',
  "--",
  "/bin/sh",
  "-c",
  "exit 0",
];

const PROBE_TIMEOUT_MS = 10_000;

const HELP_URL = "https://developers.openai.com/codex/concepts/sandboxing#prerequisites";

/** Ubuntu 24.04's AppArmor setting keeps bubblewrap, Codex's Linux sandbox, from setting up. */
const BWRAP_BLOCKED: ReviewerLimit = {
  label: "Diff only",
  message:
    "Sees only the diff: Ubuntu's AppArmor settings stop Codex's sandbox from running commands, so it can't read the rest of the code. Load the AppArmor profile for bubblewrap, then open this again.",
  helpUrl: HELP_URL,
};

const SANDBOX_FAILS: ReviewerLimit = {
  label: "Diff only",
  message:
    "Sees only the diff: Codex's sandbox can't run commands on this machine, so it can't read the rest of the code. Fix its sandbox setup, then open this again.",
  helpUrl: HELP_URL,
};

/**
 * Reads the probe's exit. A probe that didn't start, was stopped or met a CLI without the
 * `sandbox` command (a usage error) says nothing either way, so it sets no limit.
 */
export function limitOf(exit: CliExit): ReviewerLimit | null {
  if (exit.code === 0 || exit.code === null || exit.startError !== undefined) return null;
  if (/^Usage:/m.test(exit.stderr)) return null;
  return /\bbwrap\b/.test(exit.stderr) ? BWRAP_BLOCKED : SANDBOX_FAILS;
}

export async function sandboxLimit(cli: Cli): Promise<ReviewerLimit | null> {
  const exit = await readCli({
    file: cli.file,
    args: PROBE_ARGS,
    env: cli.env,
    cwd: tmpdir(),
    timeoutMs: PROBE_TIMEOUT_MS,
  });
  return limitOf(exit);
}
