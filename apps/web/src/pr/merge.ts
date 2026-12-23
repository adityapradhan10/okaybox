// How the merge box words where a PR stands: one status line, then checks, open threads and
// approvals. Worked out here from what GitHub sent, so it's pure and tested.
import type { CheckRun, CheckState, MergeState, PullRequest } from "@okaybox/contracts";

export type Tone = "success" | "warning" | "danger" | "muted";

/** What the status line's icon shows. */
export type StatusKind =
  "merged" | "closed" | "draft" | "conflicts" | "blocked" | "waiting" | "ready";

export interface MergeStatus {
  kind: StatusKind;
  tone: Tone;
  text: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** True while the PR still needs an approval it hasn't got. */
function needsReview({ approvals, required }: MergeState): boolean {
  return typeof required === "number" ? approvals < required : required.reviewRequired;
}

interface Rule {
  when(pr: PullRequest): boolean;
  status(pr: PullRequest): MergeStatus;
}

/** First match wins: what ended the PR, then what stops it merging, then what it waits on. */
const RULES: readonly Rule[] = [
  {
    when: (pr) => pr.state === "merged",
    status: () => ({ kind: "merged", tone: "success", text: "Merged." }),
  },
  {
    when: (pr) => pr.state === "closed",
    status: () => ({ kind: "closed", tone: "danger", text: "Closed without merging." }),
  },
  {
    when: (pr) => pr.merge.conflicts === true,
    status: () => ({
      kind: "conflicts",
      tone: "danger",
      text: "Conflicts with the base branch must be resolved.",
    }),
  },
  {
    when: (pr) => pr.merge.checks.failed > 0,
    status: (pr) => ({
      kind: "blocked",
      tone: "danger",
      text: `${plural(pr.merge.checks.failed, "check")} failing.`,
    }),
  },
  {
    when: (pr) => pr.merge.changesRequested.length > 0,
    status: (pr) => ({
      kind: "blocked",
      tone: "danger",
      text: `Changes requested by ${pr.merge.changesRequested.join(", ")}.`,
    }),
  },
  {
    when: (pr) => pr.state === "draft",
    status: () => ({ kind: "draft", tone: "muted", text: "Draft: not ready for review yet." }),
  },
  {
    when: (pr) => needsReview(pr.merge),
    status: () => ({ kind: "waiting", tone: "warning", text: "Review required." }),
  },
  {
    when: (pr) => pr.merge.checks.pending > 0,
    status: () => ({ kind: "waiting", tone: "warning", text: "Checks are running." }),
  },
  {
    when: (pr) => pr.merge.conflicts === null,
    status: () => ({ kind: "waiting", tone: "muted", text: "GitHub is checking for conflicts." }),
  },
];

const READY: MergeStatus = {
  kind: "ready",
  tone: "success",
  text: "Nothing stops it merging that okaybox can see.",
};

/** The merge box's status line. */
export function mergeStatus(pr: PullRequest): MergeStatus {
  return RULES.find((rule) => rule.when(pr))?.status(pr) ?? READY;
}

/** How many checks are in each state, skipped included, for the segmented bar. */
export function checkTally(runs: readonly CheckRun[]): Record<CheckState, number> {
  const tally = { passed: 0, failed: 0, pending: 0, skipped: 0 };
  for (const run of runs) tally[run.state] += 1;
  return tally;
}

/** `1 failing`, `3 running`, `12 passed`, or `None`. */
export function checksSummary(runs: readonly CheckRun[]): { text: string; tone: Tone } {
  const { passed, failed, pending, skipped } = checkTally(runs);
  if (failed > 0) return { text: `${failed} failing`, tone: "danger" };
  if (pending > 0) return { text: `${pending} running`, tone: "warning" };
  if (passed > 0) return { text: `${passed} passed`, tone: "success" };
  return { text: skipped > 0 ? `${skipped} skipped` : "None", tone: "muted" };
}

/** Open threads: `2 open`, or `None`. */
export function threadsSummary({ unresolvedThreads }: MergeState): { text: string; tone: Tone } {
  const open = unresolvedThreads.length;
  return open === 0 ? { text: "None", tone: "success" } : { text: `${open} open`, tone: "warning" };
}

/** `1 of 2`, `Review required`, `2`, or `None`. */
export function approvalsSummary(merge: MergeState): { text: string; tone: Tone } {
  const { approvals, required } = merge;
  const tone = needsReview(merge) ? "warning" : approvals > 0 ? "success" : "muted";
  if (typeof required === "number") return { text: `${approvals} of ${required}`, tone };
  if (required.reviewRequired) {
    return { text: approvals === 0 ? "Review required" : `${approvals}, more needed`, tone };
  }
  return { text: approvals === 0 ? "None" : String(approvals), tone };
}

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** `42s`, `3m 12s`, `1h 4m`; "" when it hasn't run or finished. */
export function checkDuration({ startedAt, completedAt }: CheckRun): string {
  if (!startedAt || !completedAt) return "";
  const ms = Math.max(0, Date.parse(completedAt) - Date.parse(startedAt));
  if (Number.isNaN(ms)) return "";
  if (ms < MINUTE) return `${Math.round(ms / SECOND)}s`;
  const seconds = Math.floor((ms % MINUTE) / SECOND);
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m ${seconds}s`;
  return `${Math.floor(ms / HOUR)}h ${Math.floor((ms % HOUR) / MINUTE)}m`;
}

const STATE_WORDS: Record<CheckState, string> = {
  passed: "Passed",
  failed: "Failed",
  pending: "Running",
  skipped: "Skipped",
};

/** A check's state as words, for its icon's label. */
export const checkStateLabel = (state: CheckState): string => STATE_WORDS[state];

/** The first seven characters, as GitHub shows a commit. */
export const shortSha = (sha: string): string => sha.slice(0, 7);
