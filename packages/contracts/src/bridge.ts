// The API the preload exposes on window.okaybox. Add a method here first, then
// its handler in apps/desktop, then UI in apps/web.
import type {
  AuthState,
  Inbox,
  InboxLayout,
  KeyBindings,
  Platform,
  PullRequest,
  PullRequestCheck,
  PullRequestDiff,
  PullRequestRef,
  PullRequestTimeline,
  Result,
  Theme,
} from "./domain.ts";
import type {
  DraftChange,
  DraftComment,
  Gist,
  NewComment,
  PostReviewInput,
  PostReviewResult,
  ReviewerChoice,
  ReviewerId,
  ReviewerStatus,
  ReviewRun,
} from "./reviews.ts";

export type Unsubscribe = () => void;

export interface DesktopBridge {
  readonly platform: Platform;
  readonly version: string;

  auth: {
    getState(): Promise<Result<AuthState>>;
    /**
     * Starts "Sign in with GitHub" (the device flow): copies the code, opens the browser and
     * returns the pending state with the code to show. Approval arrives through onChange.
     */
    startDeviceFlow(): Promise<Result<AuthState>>;
    /** Signs in as one of the `gh` CLI's github.com accounts, from `ghLogins`. */
    useGhCli(login: string): Promise<Result<AuthState>>;
    /** Signs out, or cancels a pending device sign-in. */
    signOut(): Promise<Result<AuthState>>;
    onChange(listener: (state: AuthState) => void): Unsubscribe;
  };

  inbox: {
    /** Returns the viewer's cached inbox, from memory or disk, without a network call. */
    get(): Promise<Result<Inbox>>;
    /**
     * Fetches from GitHub; the new inbox arrives through onChange. Main also refreshes on its own
     * (window focus and a timer) and pushes those results the same way.
     */
    refresh(): Promise<Result<void>>;
    /** Leaves an org's PRs out of the inbox, or brings them back. Takes effect at once. */
    setOrgHidden(org: string, hidden: boolean): Promise<Result<Inbox>>;
    /** Changes the sidebar's layout and saves it. Takes effect at once. */
    setLayout(change: Partial<InboxLayout>): Promise<Result<Inbox>>;
    onChange(listener: (inbox: Inbox) => void): Unsubscribe;
  };

  keyBindings: {
    /** The bindings the viewer changed, from settings.json. */
    get(): Promise<Result<KeyBindings>>;
    /** Saves them, replacing what was there; {} puts every default back. */
    set(changed: KeyBindings): Promise<Result<void>>;
  };

  appearance: {
    /** The theme from settings.json; "system" until the viewer picks one. */
    getTheme(): Promise<Result<Theme>>;
    /** Saves the theme and applies it to the window at once. */
    setTheme(theme: Theme): Promise<Result<void>>;
  };

  localData: {
    /**
     * Signs out and deletes everything okaybox stored on this machine. The new sign-in state
     * arrives through auth.onChange.
     */
    clear(): Promise<Result<void>>;
  };

  pullRequest: {
    /** Returns the PR from main's cache, or fetches it the first time. */
    get(ref: PullRequestRef): Promise<Result<PullRequest>>;
    /** Fetches the PR from GitHub again. */
    refresh(ref: PullRequestRef): Promise<Result<PullRequest>>;
    /** Asks GitHub whether the PR changed, with one conditional request (free when it didn't). */
    check(ref: PullRequestRef): Promise<Result<PullRequestCheck>>;
    /**
     * The diff of the commits `get` last returned, from the cache or GitHub. Fails when the PR has
     * newer commits and their diff isn't cached: refresh first.
     */
    diff(ref: PullRequestRef): Promise<Result<PullRequestDiff>>;
    /**
     * The PR's history: its newest 100 events and when it was opened, from main's cache or GitHub.
     * Kept until the PR is fetched again.
     */
    timeline(ref: PullRequestRef): Promise<Result<PullRequestTimeline>>;
    /**
     * Sets GitHub's viewed flag on one of the PR's files, private to the viewer. Fails when GitHub
     * refuses; the flag is then as it was.
     */
    setViewed(ref: PullRequestRef, path: string, viewed: boolean): Promise<Result<void>>;
  };

  reviewers: {
    /**
     * Every reviewer for Settings: installed, signed in, version, on or off, and how often the
     * signed-in account discards its drafts, worked out from saved drafts. Spends none of the
     * viewer's usage.
     */
    status(): Promise<Result<ReviewerStatus[]>>;
    /** Turns a reviewer on or off. Off leaves it out of the picker and refuses its runs. */
    setEnabled(id: ReviewerId, enabled: boolean): Promise<Result<void>>;
    /**
     * Every reviewer that's on, whether it can run, and what a run on the PR would cover. Spends
     * none of the viewer's usage.
     */
    list(ref: PullRequestRef): Promise<Result<ReviewerChoice>>;
    /**
     * Starts the chosen reviewers on the head `pullRequest.get` last returned, each in parallel, and
     * returns their runs at once. A reviewer already running on the PR keeps its run. Drafts arrive
     * through `drafts.onChange` as each one finishes. Leaving the PR doesn't stop them; signing
     * out does.
     */
    run(ref: PullRequestRef, reviewers: ReviewerId[]): Promise<Result<ReviewRun[]>>;
    /** Stops one run. Stopping a run that already ended does nothing. */
    stop(runId: string): Promise<Result<void>>;
    /** Stops every run on the PR. */
    stopAll(ref: PullRequestRef): Promise<Result<void>>;
    /** The latest run of each reviewer on the PR, this session. */
    runs(ref: PullRequestRef): Promise<Result<ReviewRun[]>>;
    /**
     * The gist each reviewer last wrote on the PR, newest first, kept from earlier sessions too. A
     * new one arrives with the run's drafts: list again on `drafts.onChange`.
     */
    gists(ref: PullRequestRef): Promise<Result<Gist[]>>;
    /** A run started, made progress or ended. */
    onProgress(listener: (run: ReviewRun) => void): Unsubscribe;
  };

  drafts: {
    /**
     * Every draft the signed-in account has on the PR, hidden, discarded and posted ones included:
     * agreement first, then severity, then file and line.
     */
    list(ref: PullRequestRef): Promise<Result<DraftComment[]>>;
    /**
     * Edits, approves, discards or restores one draft. Discarding remembers it for the repo, so it
     * doesn't come back; restoring forgets that. A posted draft can't change.
     */
    update(ref: PullRequestRef, id: string, change: DraftChange): Promise<Result<DraftComment>>;
    /**
     * Saves the viewer's own comment as a pending draft on the head `pullRequest.diff` last
     * returned. Fails when its lines aren't in that diff, or a range leaves its hunk.
     */
    comment(ref: PullRequestRef, comment: NewComment): Promise<Result<DraftComment>>;
    /**
     * Posts every approved draft and the summary as one GitHub review, in one request: the only
     * thing that posts. Nothing is sent unless `input` matches main's approved drafts on the head
     * `pullRequest.get` last returned. On failure every draft stays as it was.
     */
    post(input: PostReviewInput): Promise<Result<PostReviewResult>>;
    /**
     * The viewer says the try that lost its connection is on GitHub: its drafts become posted, the
     * way a landed review's would, and nothing is sent.
     */
    markPosted(ref: PullRequestRef): Promise<Result<void>>;
    /** The PR's drafts changed: list them again. */
    onChange(listener: (ref: PullRequestRef) => void): Unsubscribe;
  };
}

declare global {
  interface Window {
    okaybox: DesktopBridge;
  }
}
