// Domain types that cross the main/renderer boundary. Plain data only: every
// value must survive structured clone. See docs/internals/02_ipc-contracts.md.

export type Platform = "darwin" | "linux";

export interface AppInfo {
  platform: Platform;
  version: string;
}

// ---------------------------------------------------------------------------
// Errors

export type BridgeErrorCode =
  | "not_implemented"
  | "signed_out"
  | "github_error"
  | "rate_limited"
  | "reviewer_unavailable"
  | "reviewer_failed"
  | "invalid_input"
  | "internal";

export interface BridgeError {
  code: BridgeErrorCode;
  message: string;
}

/** Every bridge call resolves to a Result. Calls never reject. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: BridgeError };

// ---------------------------------------------------------------------------
// Auth (docs/internals/04_github.md)

export type AuthSource = "device-flow" | "gh-cli";

export type AuthState =
  | {
      status: "signed-out";
      /** github.com accounts the `gh` CLI is signed in to, its active account first. */
      ghLogins: string[];
      /** Why the viewer was signed out, shown on the sign-in screen. */
      reason?: string;
      /** The installed gh version, when it's too old for okaybox to read its accounts. */
      ghOutdated?: string;
    }
  | { status: "pending"; userCode: string; verificationUri: string; expiresAt: number }
  | {
      status: "signed-in";
      login: string;
      avatarUrl: string;
      source: AuthSource;
      /** A device sign-in kept only in memory because there is no OS keyring to store it in. */
      sessionOnly?: boolean;
    };

// ---------------------------------------------------------------------------
// Pull requests

/** Identifies a pull request: owner/repo#number. */
export interface PullRequestRef {
  owner: string;
  repo: string;
  number: number;
}

export type ChecksState = "success" | "failure" | "pending" | "none";

/**
 * GitHub's review decision: the branch's required reviews were given, changes were requested, or
 * reviews are still required. Null when the branch requires no review.
 */
export type ReviewDecision = "approved" | "changes_requested" | "review_required";

export interface InboxItem {
  ref: PullRequestRef;
  title: string;
  author: string;
  authorIsBot: boolean;
  url: string;
  isDraft: boolean;
  headSha: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  checks: ChecksState;
  /** The viewer opened this PR. GitHub lets them comment on it, never approve or request changes. */
  own: boolean;
  /**
   * When the PR started waiting on the viewer: their review was requested, or, for their own PR,
   * it was marked ready for review or opened. The inbox sorts by this, oldest first.
   */
  requestedAt: string;
  /**
   * True when the request couldn't be traced to the viewer or one of their teams (a nested team,
   * or a long history), so `requestedAt` is the newest team request or when the PR was opened.
   */
  requestedAtApproximate: boolean;
  /** When the PR last changed on GitHub. The viewer's own PRs sort by this. */
  updatedAt: string;
  reviewDecision: ReviewDecision | null;
  /**
   * Reviews still requested, as user logins and `org/team` slugs, from the PR's recent timeline.
   * A reviewer whose request is older than that timeline can be missing.
   */
  reviewers: string[];
  /** Assigned users' logins, from the same timeline, so an old assignment can be missing. */
  assignees: string[];
}

/**
 * Whether okaybox can read an org's pull requests. `needs-approval`: the org restricts OAuth app
 * access and hasn't approved the app the viewer signed in through. `needs-sso`: the org enforces
 * SAML SSO and the token isn't authorized for it.
 */
export type OrgAccess = "ok" | "needs-approval" | "needs-sso";

export interface OrgStatus {
  login: string;
  access: OrgAccess;
  /** The GitHub page that fixes `access`. Absent when access is `ok`. */
  fixUrl?: string;
  /** The viewer chose to leave this org's pull requests out of the inbox. */
  hidden: boolean;
}

/** Why the last refresh failed. The inbox keeps the list from `refreshedAt`. */
export interface InboxProblem {
  kind: "offline" | "rate_limited" | "failed";
  message: string;
  /** When okaybox tries again on its own; null when offline (next tick) or after it gave up. */
  retryAt: number | null;
}

/** How the viewer laid out the sidebar, kept in settings.json. */
export interface InboxLayout {
  /** The viewer's own open PRs are listed beside their review requests. On by default. */
  showOwn: boolean;
  /** Each repository folder the viewer collapsed, as `owner/repo`. */
  collapsed: string[];
  /** The one repository shown, as `owner/repo`; null shows them all. */
  only: string | null;
}

export interface Inbox {
  /**
   * Pull requests waiting on the viewer: review requests and, with `layout.showOwn`, their own
   * open PRs. Without those from hidden orgs.
   */
  items: InboxItem[];
  layout: InboxLayout;
  /** The viewer's orgs, and any other org GitHub wouldn't show, by login. */
  orgs: OrgStatus[];
  /** When this list was fetched from GitHub, this session or an earlier one. Null before the first fetch. */
  refreshedAt: number | null;
  /** A refresh is running, from the viewer or in the background. */
  refreshing: boolean;
  /** Null once a refresh succeeds. */
  problem: InboxProblem | null;
}

/** A GitHub account as the PR screen shows it. */
export interface Person {
  login: string;
  /** GitHub's avatar address. The renderer loads it through main (`proxiedImage`), never directly. */
  avatarUrl: string;
}

/**
 * Where a reviewer stands on the PR: asked and not reviewed since (`pending`), or their latest
 * review. An approval or a request for changes outranks a later comment, as on GitHub.
 */
export type ReviewerState =
  "pending" | "approved" | "changes_requested" | "commented" | "dismissed";

/** A requested reviewer, or someone who reviewed. */
export interface PrReviewer {
  /** A user's login, or a team as `org/team`. */
  login: string;
  /** "" when GitHub has none. */
  avatarUrl: string;
  team: boolean;
  state: ReviewerState;
}

/** One of the PR's labels. */
export interface PrLabel {
  name: string;
  /** GitHub's colour for it: six hex digits, without `#`. */
  color: string;
}

/** Where the PR stands on GitHub: open and ready for review, open as a draft, merged or closed. */
export type PullRequestState = "open" | "draft" | "merged" | "closed";

/** One check's outcome. `pending` is queued or running; `skipped` also covers stale checks. */
export type CheckState = "passed" | "failed" | "pending" | "skipped";

/** A check run (GitHub Actions or another app) or a commit status on the PR's head commit. */
export interface CheckRun {
  name: string;
  /** The workflow or app that ran it, or the account that set the status; null when GitHub doesn't say. */
  source: string | null;
  state: CheckState;
  /** A status's own words, such as "Build succeeded"; null for a check run. */
  description: string | null;
  /** ISO 8601; null before it starts, and for a status. */
  startedAt: string | null;
  /** ISO 8601; null until it finishes. */
  completedAt: string | null;
  /** Its page on GitHub or the app's site; null when there's none. */
  url: string | null;
}

/** One commit of the PR. */
export interface CommitSummary {
  sha: string;
  /** The message's first line. */
  headline: string;
  /** The author's GitHub login, or the name in the commit when it's no GitHub account. */
  author: string;
  /** Empty when GitHub has no avatar for the author. */
  avatarUrl: string;
  /** ISO 8601. */
  committedAt: string;
  url: string;
}

/** A check run or commit status count, for "12 of 12 passed". Skipped checks aren't counted. */
export interface CheckCounts {
  passed: number;
  failed: number;
  pending: number;
}

export interface ThreadReply {
  author: string;
  /** Markdown. */
  body: string;
  createdAt: string;
}

/** A review thread on GitHub. Read-only in okaybox. */
export interface ReviewThread {
  author: string;
  /** The first comment's author's avatar; absent in PRs kept before okaybox showed them. */
  avatarUrl?: string;
  path: string;
  /** The line on `side`; null when the thread is outdated or about the whole file. */
  line: number | null;
  /** LEFT is the base (deleted lines), RIGHT the head. */
  side: "LEFT" | "RIGHT";
  resolved: boolean;
  /** The lines it was written on have changed since. */
  outdated: boolean;
  /** The first comment, as markdown. */
  body: string;
  createdAt: string;
  replies: number;
  /** Up to 19 of the replies, oldest first. */
  firstReplies: ThreadReply[];
  url: string;
}

/** Whether the PR can merge, as far as the viewer can see. */
export interface MergeState {
  checks: CheckCounts;
  /**
   * Every check run and commit status on the head commit, failing first, then running, passed and
   * skipped.
   */
  checkRuns: CheckRun[];
  unresolvedThreads: ReviewThread[];
  /** Logins whose latest review requests changes. */
  changesRequested: string[];
  /** Null while GitHub is still computing it. */
  conflicts: boolean | null;
  approvals: number;
  /** Who approved, from their latest review. */
  approvedBy: Person[];
  /**
   * Approvals the base branch requires, when the viewer can read its protection rule. Otherwise
   * whether GitHub still wants a review, from the PR's review decision.
   */
  required: number | { reviewRequired: boolean };
}

export interface LinkedIssue {
  /** `owner/repo#number`, or `#number` in the PR's own repository. */
  label: string;
  title: string;
  url: string;
}

export interface ChangedFile {
  path: string;
  additions: number;
  deletions: number;
  /** GitHub's viewed flag. A file that changed since it was viewed counts as not viewed. */
  viewed: boolean;
  /** Unresolved review threads on this file. */
  threads: number;
}

/** The PR screen's data, from one GraphQL query (plus pages of files past the first 100). */
export interface PullRequest {
  ref: PullRequestRef;
  /** GitHub's node id for the PR, which its mutations take. */
  id: string;
  title: string;
  /** The author's description, as Markdown source. */
  body: string;
  author: string;
  /** The author's avatar address. */
  authorAvatar: string;
  url: string;
  state: PullRequestState;
  baseRef: string;
  headRef: string;
  baseSha: string;
  headSha: string;
  isDraft: boolean;
  additions: number;
  deletions: number;
  changedFiles: number;
  merge: MergeState;
  linkedIssues: LinkedIssue[];
  /** The newest 100 commits, oldest first. */
  commits: CommitSummary[];
  /** All the PR's commits, which can be more than `commits`. */
  commitCount: number;
  files: ChangedFile[];
  /** The first 100 review threads, resolved ones included. */
  threads: ReviewThread[];
  /** Requested reviewers first, then those who reviewed; never the author. */
  reviewers: PrReviewer[];
  /** The first 20 labels. */
  labels: PrLabel[];
}

/** Who did something on the PR's timeline. */
export interface TimelineActor {
  /** "ghost" for a deleted account. */
  login: string;
  /** "" when GitHub has none. */
  avatarUrl: string;
}

/**
 * One entry of the PR's history. Text from GitHub (a review or comment) is its first line as plain
 * text, never markup.
 */
export type TimelineItem = { at: string; actor: TimelineActor } & (
  | { kind: "opened" }
  /** Commits next to each other on the timeline, as one push. */
  | { kind: "commits"; commits: Array<{ sha: string; headline: string }> }
  | { kind: "force_pushed"; before: string | null; after: string | null }
  /** `reviewer`: a login, or `org/team`. */
  | { kind: "review_requested" | "review_request_removed"; reviewer: string }
  | {
      kind: "reviewed";
      state: Exclude<ReviewerState, "pending">;
      text: string;
      url: string;
    }
  | { kind: "commented"; text: string; url: string }
  | { kind: "labeled" | "unlabeled"; label: PrLabel }
  | { kind: "renamed"; from: string; to: string }
  | { kind: "base_changed"; from: string; to: string }
  | { kind: "ready_for_review" | "converted_to_draft" | "closed" | "reopened" }
  | { kind: "merged"; sha: string; into: string }
);

/** The PR's history, oldest first. */
export interface PullRequestTimeline {
  items: TimelineItem[];
  /** Events older than these that GitHub has and okaybox didn't fetch, after "opened". */
  earlier: number;
}

/** What the conditional check on open found. */
export interface PullRequestCheck {
  /** The head commit on GitHub now. A different one than shown means new commits. */
  headSha: string;
  /** True when anything about the PR changed since okaybox last fetched it. */
  changed: boolean;
}

/** One file's part of the diff. */
export interface FilePatch {
  path: string;
  /** The old path of a renamed file. */
  previousPath?: string;
  /** The file's hunks, from its first `@@` line; null when there are none to show. */
  patch: string | null;
  /** True when `patch` is null because GitHub wouldn't send it, not because no lines changed. */
  tooLarge: boolean;
}

/** The diff between two commits, so a cached one is never stale. */
export interface PullRequestDiff {
  ref: PullRequestRef;
  baseSha: string;
  headSha: string;
  files: FilePatch[];
}

// ---------------------------------------------------------------------------
// Key bindings (docs/product/06_keyboard.md)

/**
 * The bindings the viewer changed, by action id: the new binding, or null when it's off. An action
 * that isn't listed keeps its default.
 */
export type KeyBindings = Readonly<Record<string, string | null>>;

// ---------------------------------------------------------------------------
// Appearance

/** The window's colours: the OS's light or dark setting, or one of them always. */
export type Theme = "system" | "light" | "dark";

export const THEMES: readonly Theme[] = ["system", "light", "dark"];
