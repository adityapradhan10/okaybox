/**
 * What every reviewer is given and must return. A reviewer is an agent CLI the user already runs
 * on their own subscription (Claude Code, Codex); okaybox ships no model.
 * See docs/internals/03_reviewers.md.
 *
 * - prompt:   the review instructions and the PR as fenced data (week 5)
 * - coverage: which files' diffs fit the budget, for the picker before a run (week 5)
 * - schema:   the findings schema both CLIs accept, and its validator (week 5)
 * - clean:    findings fitted to the diff, unsafe suggestions removed (week 5)
 * - adapter:  what every reviewer adapter does: detect, run, progress, cancel (week 5)
 * - process, cli: running a reviewer CLI and finding it on disk (week 5)
 * - run, outcome: detecting and running a reviewer CLI, and the failures every adapter reads the
 *   same way (week 6)
 */
export type {
  Detection,
  FailureKind,
  ReviewerAdapter,
  ReviewerLimit,
  ReviewInput,
  RunFailure,
  RunResult,
} from "./adapter.ts";
export { cliFinder, findCli, type Cli, type FindCli } from "./cli.ts";
export { cleanFindings, type CleanedFindings } from "./clean.ts";
export {
  reviewCoverage,
  type Coverage,
  type FileCoverage,
  type SkippedFile,
  type SkipReason,
} from "./coverage.ts";
export { checkFindings, crashed, fail, interrupted, type FailedRun } from "./outcome.ts";
export { detectCli, jsonLine, runReview, type ReviewRun } from "./run.ts";
export { readCli, runCli, type CliCall, type CliExit, type Env } from "./process.ts";
export { buildReviewPrompt, type ReviewContext, type ReviewPrompt } from "./prompt.ts";
export {
  FINDINGS_SCHEMA,
  parseFindings,
  SEVERITIES,
  type Finding,
  type Findings,
  type ParsedFindings,
} from "./schema.ts";
