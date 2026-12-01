// Reviewer runs and drafts: the domain types for docs/internals/03_reviewers.md. Plain data only,
// like everything in domain.ts.
import type { PullRequestRef } from "./domain.ts";

// ---------------------------------------------------------------------------
// Reviewers (docs/internals/03_reviewers.md)

/** Reviewer adapter id. UI code treats this as opaque; never branch on it. */
export type ReviewerId = string;

/** Something on this machine that makes a reviewer see less than usual, and where the fix is. */
export interface ReviewerLimit {
  /** A short badge, such as "Diff only". */
  label: string;
  /** What the reviewer can't do, why, and what to do about it. */
  message: string;
  /** A page that explains the fix, opened in the browser. */
  helpUrl?: string;
}

export interface ReviewerInfo {
  id: ReviewerId;
  label: string;
  installed: boolean;
  signedIn: boolean;
  version?: string;
  /** The terminal command that signs in to it, such as `claude auth login`. */
  signInCommand?: string;
  limit?: ReviewerLimit;
  /** The terminal command that installs it. */
  installCommand?: string;
}

/** How often the viewer discards a reviewer's drafts: `discarded` of its last `decided`. */
export interface DiscardRate {
  discarded: number;
  /** Its drafts the viewer approved, posted or discarded, latest first: at most 50. */
  decided: number;
}

/** A reviewer in Settings: whether it can run, whether it's on, and how noisy it's been. */
export interface ReviewerStatus extends ReviewerInfo {
  /** Off leaves it out of the picker. */
  enabled: boolean;
  /** Absent before the viewer has decided 10 of its drafts. */
  discards?: DiscardRate;
}

/**
 * Why a file's diff isn't in a reviewer's prompt. `budget`: it didn't fit, and the reviewer can read
 * the file in the checkout. `no-diff`: a binary file, or one without line changes. `too-large`: over
 * 5,000 changed lines, or more than GitHub would send.
 */
export type SkipReason = "lockfile" | "generated" | "no-diff" | "deleted" | "too-large" | "budget";

export interface CoveredFile {
  path: string;
  additions: number;
  deletions: number;
}

/** Which files a run reads the diff of. The same for every reviewer. */
export interface ReviewCoverage {
  reviewed: CoveredFile[];
  skipped: (CoveredFile & { reason: SkipReason })[];
}

/** The reviewers, and what a run on the PR's current head would cover, for the picker. */
export interface ReviewerChoice {
  reviewers: ReviewerInfo[];
  /** Null when the PR's diff couldn't be read. */
  coverage: ReviewCoverage | null;
}

export type ReviewRunStatus = "running" | "done" | "failed" | "stopped";

/**
 * Why a run ended without findings. The reviewer's own: not_installed, signed_out, usage_limit,
 * too_large, unreadable_output, crashed, timed_out. Before it ran: no_git (missing or older than
 * 2.31), new_commits (the PR moved on; reload first), no_copy (the checkout failed). After it ran:
 * not_saved (its drafts couldn't be written).
 */
export type ReviewFailureKind =
  | "not_installed"
  | "signed_out"
  | "usage_limit"
  | "too_large"
  | "unreadable_output"
  | "crashed"
  | "timed_out"
  | "no_git"
  | "new_commits"
  | "no_copy"
  | "not_saved";

export interface ReviewFailure {
  kind: ReviewFailureKind;
  /** One line for the viewer. */
  message: string;
  /** What the CLI printed: the unreadable output, or the error output. */
  output?: string;
}

/** What a finished run did with its findings, for "3 new · 5 already in drafts · 2 hidden". */
export interface RunSummary {
  /** New pending drafts. */
  added: number;
  /** Folded into a draft already on the PR. */
  alreadyInDrafts: number;
  /** Hidden because they match a discarded draft. */
  hiddenByDiscards: number;
  /** Hidden because they repeat a review thread on GitHub. */
  onGitHub: number;
  /** Dropped: on lines outside the diff, where GitHub takes no comment. */
  outsideDiff: number;
  /** The reviewer's own one or two sentences. */
  text: string;
}

/**
 * One reviewer's run on a PR. Main keeps the latest per reviewer and PR for the session; leaving the
 * PR doesn't stop it.
 */
export interface ReviewRun {
  id: string;
  ref: PullRequestRef;
  reviewer: ReviewerId;
  label: string;
  headSha: string;
  status: ReviewRunStatus;
  startedAt: number;
  finishedAt?: number;
  /** What it's doing now ("Reading src/a.ts"), while it runs. */
  activity?: string;
  coverage: ReviewCoverage;
  /** Once done. */
  summary?: RunSummary;
  /** Once failed. */
  failure?: ReviewFailure;
}

/** One line of a gist: what the change does, and the files it's about. */
export interface GistPoint {
  text: string;
  /** Paths as in the diff; empty when the line isn't about particular files. */
  files: string[];
}

/**
 * What a reviewer says the PR changes, in a few lines, and a Mermaid diagram of it. The latest run
 * of each reviewer replaces its earlier one. Kept on this machine and never posted.
 */
export interface Gist {
  reviewer: ReviewerId;
  /** The reviewer's name, kept so the gist can say who wrote it after a restart. */
  label: string;
  runId: string;
  /** The head commit the run read. */
  headSha: string;
  createdAt: number;
  points: GistPoint[];
  /** Mermaid source, untrusted: render it only with Mermaid's strict security level. */
  diagram: string | null;
}

// ---------------------------------------------------------------------------
// Drafts (docs/product/05_reviewers.md)

/** No `nit`: reviewers report only problems worth fixing. */
export type Severity = "critical" | "high" | "medium" | "low";

/**
 * `hidden`: okaybox kept a finding back on its own (see `hiddenBy`); the viewer can restore it.
 * `discarded`: the viewer dropped it. Neither is ever posted.
 */
export type DraftStatus = "pending" | "approved" | "discarded" | "hidden" | "posted";

/** Why a finding was hidden: it matches a discarded draft, or repeats a GitHub review thread. */
export type HiddenReason = { kind: "discarded" } | { kind: "on-github"; url: string };

/** One reviewer's finding behind a draft, in its own words. */
export interface DraftSource {
  reviewer: ReviewerId;
  /** The reviewer's name, kept so a draft can say who raised it after a restart. */
  label: string;
  severity: Severity;
  category: string;
  title: string;
  body: string;
  suggestion?: string;
}

/**
 * A draft inline comment. Reviewer findings become drafts; nothing reaches GitHub until the viewer
 * approves it and posts. Drafts are kept per GitHub account and PR, across head commits: when the
 * viewer loads new commits, each moves to the same lines or becomes outdated.
 */
export interface DraftComment {
  id: string;
  ref: PullRequestRef;
  /** The head commit its line numbers are on. */
  headSha: string;
  /**
   * Set when the code under it changed: the head commit okaybox last looked for its lines on, in
   * vain. An outdated draft keeps the old place and lines, can't be approved and is never posted.
   * Each reload to new commits looks for its lines again.
   */
  outdatedOn?: string;
  path: string;
  side: "LEFT" | "RIGHT";
  line: number;
  /** The last line of a range; absent for a single line. */
  endLine?: number;
  /** The text of those lines when it was added. */
  lines: string[];
  /** The highest of its sources'. Null for the viewer's own comment until a reviewer raises it too. */
  severity: Severity | null;
  /** Empty for the viewer's own comment. */
  title: string;
  /** Current text, possibly the viewer's own, which then holds any suggestion block itself. */
  body: string;
  /** Replacement lines GitHub can apply, from its first source. Gone once the viewer edits `body`. */
  suggestion?: string;
  /** Every reviewer that raised it. More than one means they agree. */
  sources: DraftSource[];
  /** The viewer wrote it ("Your comment"). A reviewer that raises it too joins `sources`. */
  own?: boolean;
  status: DraftStatus;
  /** Set while `status` is `hidden`. */
  hiddenBy?: HiddenReason;
  /** `body` is the viewer's: they rewrote it, or wrote the draft. */
  edited: boolean;
  /** The run that added it, for the "New" mark. */
  runId?: string;
  createdAt: number;
  /** When the viewer last approved, discarded or posted it; absent while pending or hidden. */
  decidedAt?: number;
}

/**
 * One change the viewer makes to a draft. `pending` also restores a discarded or hidden draft, and
 * takes back an approval. `body` is the whole text, suggestion block included (`draftText`).
 */
export type DraftChange = { body: string } | { status: "pending" | "approved" | "discarded" };

/** A comment the viewer writes on lines of the diff on screen. It becomes a pending draft. */
export interface NewComment {
  path: string;
  side: "LEFT" | "RIGHT";
  line: number;
  /** The last line of a range, in the same hunk; absent for a single line. */
  endLine?: number;
  body: string;
}

export type ReviewEvent = "COMMENT" | "APPROVE" | "REQUEST_CHANGES";

/** What the post sheet showed when the viewer confirmed it. Main sends exactly this, or nothing. */
export interface PostReviewInput {
  ref: PullRequestRef;
  event: ReviewEvent;
  /** The summary, written only by the viewer; "" for none. */
  summary: string;
  /** The head commit on screen. The review is posted on it, even if the PR has newer ones. */
  headSha: string;
  /** Every approved draft in the sheet, with the text it showed. */
  drafts: { id: string; text: string }[];
  /**
   * The viewer was told an earlier try may have landed, and chose to send anyway. Without it, main
   * sends nothing while such a try is unaccounted for.
   */
  sendAgain?: true;
}

/** One of the viewer's reviews on the PR that wasn't there before the lost try. */
export interface NewReview {
  url: string;
  state: "COMMENTED" | "APPROVED" | "CHANGES_REQUESTED" | "DISMISSED";
  /** ISO 8601. */
  submittedAt: string | null;
  comments: number;
}

/** The review is on GitHub. */
export interface PostedReview {
  kind: "posted";
  url: string;
  /**
   * An earlier try that lost its connection turned out to have landed, so nothing was sent now. Its
   * drafts are marked posted; anything the viewer changed since is still theirs to post.
   */
  earlier: boolean;
}

/**
 * An earlier try lost its connection, and okaybox can't tell if it landed. Nothing was sent: the
 * viewer decides, with `drafts.markPosted` or by posting again with `sendAgain`.
 */
export interface UnsurePost {
  kind: "unsure";
  /** The viewer's reviews on the PR since that try, oldest first. */
  reviews: NewReview[];
}

export type PostReviewResult = PostedReview | UnsurePost;
