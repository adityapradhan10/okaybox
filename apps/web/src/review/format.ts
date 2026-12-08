// How the AI review section writes runs, coverage and drafts. Pure, so it's tested.
import type {
  DraftComment,
  ReviewCoverage,
  ReviewFailureKind,
  ReviewRun,
  Severity,
  SkipReason,
} from "@okaybox/contracts";

import { updatedAgo } from "../inbox/format.ts";
import { detailsOf, listedIn, runningIn, type ReviewView } from "./view.ts";

export const SEVERITY: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
};

/** A severity's badge tone: the two strongest read as danger, medium as warning, low as neutral. */
export const severityTone = (severity: Severity): "danger" | "warning" | "neutral" =>
  severity === "critical" || severity === "high"
    ? "danger"
    : severity === "medium"
      ? "warning"
      : "neutral";

export const SKIPPED: Record<SkipReason, string> = {
  lockfile: "Lockfile",
  generated: "Generated",
  "no-diff": "No lines to review",
  deleted: "Deleted",
  "too-large": "Too large",
  budget: "Past the size budget",
};

/** What a failed run is called, and what to do beyond what its message says. */
export const FAILED: Record<ReviewFailureKind, { title: string; fix?: string }> = {
  not_installed: { title: "Not installed", fix: "Install it, then run again." },
  signed_out: { title: "Signed out" },
  usage_limit: { title: "Usage limit" },
  too_large: { title: "Too large", fix: "Try another reviewer, or review this PR yourself." },
  unreadable_output: { title: "Unreadable output", fix: "okaybox never guesses. Run again." },
  crashed: { title: "Crashed" },
  timed_out: { title: "Timed out" },
  no_git: { title: "Git needed" },
  new_commits: { title: "New commits" },
  no_copy: { title: "No copy of the PR" },
  not_saved: { title: "Not saved" },
};

export const KEPT = "Nothing was added. Drafts you already had are kept.";

const shortSha = (sha: string) => sha.slice(0, 7);

/** "Claude Code", "Claude Code and Codex", "A, B and C". */
export const namesOf = (labels: readonly string[]): string =>
  labels.length < 2
    ? labels.join("")
    : `${labels.slice(0, -1).join(", ")} and ${labels.at(-1) ?? ""}`;

/** 0:48, 1:12, 61:05. */
function elapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** How long a run took, or has taken so far. */
export const runTime = (run: ReviewRun, now: number) =>
  elapsed((run.finishedAt ?? now) - run.startedAt);

const files = (count: number) => (count === 1 ? "1 file" : `${count} files`);

const total = ({ reviewed, skipped }: ReviewCoverage) => reviewed.length + skipped.length;

/** The picker's line: "Reviews 42 of 61 files · 12 past the size budget". */
export function coverageLine(coverage: ReviewCoverage | null): string {
  if (!coverage) return "okaybox couldn't read the diff to say what it would review.";
  const { reviewed, skipped } = coverage;
  if (skipped.length === 0) return `Reviews ${files(total(coverage))}`;
  const budget = skipped.filter(({ reason }) => reason === "budget").length;
  const past = budget > 0 ? ` · ${budget} past the size budget` : "";
  return `Reviews ${reviewed.length} of ${files(total(coverage))}${past}`;
}

/** A finished run in one line: "3 new · 1 already in drafts · reviewed 42 of 61 files". */
export function summaryLine({ summary, coverage, headSha }: ReviewRun, shown: string | null) {
  const counts = summary
    ? ([
        [summary.added, "new"],
        [summary.alreadyInDrafts, "already in drafts"],
        [summary.hiddenByDiscards, "hidden by discards"],
        [summary.onGitHub, "already on GitHub"],
        [summary.outsideDiff, "dropped, outside the diff"],
      ] as const)
    : [];
  const said = counts.flatMap(([count, what]) => (count > 0 ? [`${count} ${what}`] : []));
  const all = total(coverage);
  const reviewed =
    coverage.reviewed.length === all
      ? `reviewed ${files(all)}`
      : `reviewed ${coverage.reviewed.length} of ${files(all)}`;
  const at = headSha === shown ? "" : ` at ${shortSha(headSha)}`;
  return [...(said.length > 0 ? said : ["no findings"]), `${reviewed}${at}`].join(" · ");
}

/** The line beside the heading. */
export function sectionStatus(view: ReviewView, now: number): string {
  const running = runningIn(view)[0];
  if (running) return `Running on ${shortSha(running.headSha)}.`;
  if (view.runs.length > 0) {
    const last = Math.max(...view.runs.map((run) => run.finishedAt ?? run.startedAt));
    return `${namesOf(view.runs.map((run) => run.label))}, ${updatedAgo(last, now)}.`;
  }
  if (!view.drafts) return "";
  return view.drafts.length > 0 ? "Drafts from earlier runs." : "Not run yet.";
}

/** "src/retry.ts:40–44", with the commit when the PR has moved on from it. */
export function draftPlace(draft: DraftComment, shown: string | null): string {
  const { path, line, endLine = line, side, headSha } = draft;
  const lines = endLine === line ? `${line}` : `${line}–${endLine}`;
  const old = side === "LEFT" ? " (deleted)" : "";
  const at = headSha === shown ? "" : ` at ${shortSha(headSha)}`;
  return `${path}:${lines}${old}${at}`;
}

/** Who raised a draft: "Codex", "Claude Code and Codex agree", "You" or "You · Codex". */
export function raisedBy({ sources, own }: DraftComment): string {
  const names = namesOf(sources.map((source) => source.label));
  const reviewers = sources.length > 1 ? `${names} agree` : names;
  if (!own) return reviewers;
  return reviewers ? `You · ${reviewers}` : "You";
}

/** The compare view's chips: "You" if the viewer wrote it, then each reviewer that raised it. */
export const chipsOf = ({ sources, own }: DraftComment): string[] => [
  ...(own ? ["You"] : []),
  ...sources.map((source) => source.label),
];

/** "3 hidden: 1 by discards, 2 already on GitHub". */
export function hiddenLine(hidden: readonly DraftComment[]): string {
  const onGitHub = hidden.filter((draft) => draft.hiddenBy?.kind === "on-github").length;
  const discards = hidden.length - onGitHub;
  if (onGitHub === 0) return `${discards} hidden by discards`;
  if (discards === 0) return `${onGitHub} hidden, already on GitHub`;
  return `${hidden.length} hidden: ${discards} by discards, ${onGitHub} already on GitHub`;
}

/** Why one draft is in the hidden list. */
export const hiddenWhy = ({ hiddenBy }: DraftComment) =>
  hiddenBy?.kind === "discarded" ? "Like a draft you discarded" : "Discarded";

/** "2 outdated: the code changed since". */
export const outdatedLine = (count: number) =>
  `${count} outdated: the code changed since ${count === 1 ? "it was" : "they were"} drafted`;

/** "1 of 5 drafts approved." */
export function approvedLine(view: ReviewView): string {
  const listed = listedIn(view);
  const approved = listed.filter(({ status }) => status === "approved").length;
  return `${approved} of ${listed.length} ${listed.length === 1 ? "draft" : "drafts"} approved.`;
}

/** Text split at its `code` spans: every second piece is code. */
export const codeSpans = (text: string): string[] => text.split(/(?<!`)`([^`\n]+)`(?!`)/);

/** The link that opens a run's details: "3 not reviewed", or its output. Null when it has none. */
export function detailsLabel(run: ReviewRun, open: boolean): string | null {
  const kind = detailsOf(run);
  if (kind === "files") return `${run.coverage.skipped.length} not reviewed`;
  if (kind === "output") return open ? "Hide its output" : "Show its output";
  return null;
}
