// What every reviewer adapter does. Orchestration and UI read `id`, `label` and these results,
// never a reviewer's name. See docs/internals/03_reviewers.md#adapter-interface.
import type { ReviewerId, ReviewerLimit, ReviewFailureKind } from "@okaybox/contracts";

import type { Findings } from "./schema.ts";

export type { ReviewerLimit };

/** Whether the CLI can run. Found without spending the viewer's usage. */
export interface Detection {
  installed: boolean;
  signedIn: boolean;
  version?: string;
  /** Set when something on this machine makes the reviewer see less than usual. */
  limit?: ReviewerLimit;
}

export interface ReviewInput {
  /** The prompt from `buildReviewPrompt`, sent on stdin. */
  prompt: string;
  /** The PR's read-only checkout: the process's working directory. Never the user's own copy. */
  checkout: string;
}

/**
 * Why a run produced no findings. Each kind has its own message and way out in the UI. The
 * contract's other kinds come from main, before or after the reviewer runs.
 */
export type FailureKind =
  Exclude<ReviewFailureKind, "no_git" | "new_commits" | "no_copy" | "not_saved"> | "stopped";

export interface RunFailure {
  kind: FailureKind;
  /** One line for the viewer. */
  message: string;
  /** What the CLI printed, kept for diagnostics: the unreadable output, or the error output. */
  output?: string;
}

/** A run never throws: it ends in findings or in one failure. */
export type RunResult = { ok: true; value: Findings } | { ok: false; error: RunFailure };

export interface ReviewerAdapter {
  id: ReviewerId;
  label: string;
  /** The terminal command that signs in to the CLI, for the picker. */
  signInCommand?: string;
  /** The terminal command that installs the CLI, for Settings. */
  installCommand?: string;
  detect(): Promise<Detection>;
  /**
   * Reviews the checkout. Aborting `signal` stops the run, and a run that outlives the adapter's
   * timeout stops on its own; either way only the process this run started is killed.
   * `onProgress` gets a short line on what the reviewer is doing ("Reading src/a.ts").
   */
  run(
    input: ReviewInput,
    signal: AbortSignal,
    onProgress: (activity: string) => void,
  ): Promise<RunResult>;
}
