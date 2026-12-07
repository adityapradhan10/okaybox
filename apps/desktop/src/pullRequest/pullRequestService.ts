// Pull requests the viewer opened, held in main with the ETag of their last
// check, and on disk so they open from cache after a restart too. A PR opens
// from here, then one conditional `GET pulls/{n}` says whether it changed; a
// 304 is free. A viewer change drops them from memory.
//
// Diffs are kept on disk by base and head commit. GitHub's diff call answers for
// the newest commit, so a fetched diff counts only if the head hasn't moved.
// See docs/internals/04_github.md#traps.
import type {
  DesktopBridge,
  FilePatch,
  PullRequest,
  PullRequestCheck,
  PullRequestDiff,
  PullRequestRef,
  PullRequestTimeline,
  Result,
} from "@okaybox/contracts";
import type {
  CommitMessages,
  GraphqlResult,
  PullRequestCheckResult,
  ViewedChange,
} from "@okaybox/source-control-github";

import { githubFailure, signedOut, type GithubAuth } from "../github/failure.ts";
import type { DiffCache } from "./diffCache.ts";
import type { PullRequestCache, StoredPullRequest } from "./prCache.ts";

export interface PullRequestDeps {
  auth: GithubAuth;
  fetchPullRequest(token: string, ref: PullRequestRef): Promise<GraphqlResult<PullRequest>>;
  checkPullRequest(
    token: string,
    request: { ref: PullRequestRef; etag: string | null },
  ): Promise<PullRequestCheckResult>;
  fetchTimeline(token: string, ref: PullRequestRef): Promise<GraphqlResult<PullRequestTimeline>>;
  /** The newest commit's diff, whichever one okaybox shows. */
  fetchDiff(token: string, ref: PullRequestRef): Promise<GraphqlResult<FilePatch[]>>;
  setFileViewed(token: string, change: ViewedChange): Promise<GraphqlResult<void>>;
  fetchCommitMessages(
    token: string,
    request: { ref: PullRequestRef; headSha: string },
  ): Promise<GraphqlResult<CommitMessages>>;
  diffs: DiffCache;
  prs: Pick<PullRequestCache, "read" | "write">;
}

export type PullRequestService = DesktopBridge["pullRequest"] & {
  /** The PR's commit messages up to `headSha`, for reviewers. Fetched each time, never kept. */
  commitMessages(ref: PullRequestRef, headSha: string): Promise<Result<CommitMessages>>;
  /**
   * Forgets every PR, for "Clear local data": a PR or diff being fetched is never written. Call after
   * signing out and before queueing the delete.
   */
  forget(): void;
};

const SIGNED_OUT = signedOut("Sign in to open pull requests.");

const NEW_COMMITS: Result<never> = {
  ok: false,
  error: { code: "github_error", message: "This PR has new commits. Reload it to see the diff." },
};

const NOT_IN_PR: Result<never> = {
  ok: false,
  error: { code: "invalid_input", message: "That file isn't part of this PR." },
};

const keyOf = (ref: PullRequestRef) => `${ref.owner}/${ref.repo}#${ref.number}`;

/** Runs `work`, or returns the run already going for the same key. */
function join<T>(running: Map<string, Promise<T>>, key: string, work: () => Promise<T>) {
  const current = running.get(key);
  if (current) return current;
  const run = work().finally(() => {
    if (running.get(key) === run) running.delete(key);
  });
  running.set(key, run);
  return run;
}

export function createPullRequestService(deps: PullRequestDeps): PullRequestService {
  let owner: string | null = null;
  // Counts "Clear local data", so a PR or diff fetched before it isn't written after it.
  let cleared = 0;
  const cache = new Map<string, StoredPullRequest>();
  // Fetches running now, per PR, so opening a PR twice fetches it once.
  const inFlight = new Map<string, Promise<Result<PullRequest>>>();
  const diffsInFlight = new Map<string, Promise<Result<PullRequestDiff>>>();
  const timelinesInFlight = new Map<string, Promise<Result<PullRequestTimeline>>>();

  /** The viewer and token for a call, dropping the previous viewer's PRs. */
  const session = () => {
    const login = deps.auth.login();
    const token = deps.auth.token();
    if (!login || !token) return null;
    if (owner !== login) {
      owner = login;
      cache.clear();
      inFlight.clear();
      diffsInFlight.clear();
      timelinesInFlight.clear();
    }
    return { login, token };
  };

  /** Whether an answer for `login` that started at `run` may still be kept. */
  const current = (login: string, run: number) =>
    run === cleared && owner === login && deps.auth.login() === login;

  /** Keeps an entry on disk. The cache is only for speed, so a failed write doesn't matter. */
  const store = (login: string, entry: StoredPullRequest) => {
    void deps.prs.write(login, entry).catch(() => undefined);
  };

  const fetchNow = async (ref: PullRequestRef): Promise<Result<PullRequest>> => {
    const who = session();
    if (!who) return SIGNED_OUT;
    const run = cleared;
    const result = await deps.fetchPullRequest(who.token, ref);
    if (!result.ok) return githubFailure(deps.auth, who.login, result);
    if (!current(who.login, run)) return SIGNED_OUT;
    const key = keyOf(ref);
    const entry = {
      pr: result.data,
      etag: cache.get(key)?.etag ?? null,
      latestHead: result.data.headSha,
    };
    cache.set(key, entry);
    store(who.login, entry);
    return { ok: true, value: result.data };
  };

  const fetchOnce = (ref: PullRequestRef) => join(inFlight, keyOf(ref), () => fetchNow(ref));

  /**
   * The PR as it was kept on disk, unless a fetch landed meanwhile. One kept without an ETag isn't
   * used: its first check never ran, so the next one couldn't tell what changed since.
   */
  const restore = async (login: string, ref: PullRequestRef) => {
    const run = cleared;
    const stored = await deps.prs.read(login, ref);
    if (!current(login, run)) return null;
    const key = keyOf(ref);
    const entry = cache.get(key) ?? (stored?.etag ? stored : null);
    if (entry) cache.set(key, entry);
    return entry?.pr ?? null;
  };

  const get = async (ref: PullRequestRef): Promise<Result<PullRequest>> => {
    const who = session();
    if (!who) return SIGNED_OUT;
    const pr = cache.get(keyOf(ref))?.pr ?? (await restore(who.login, ref));
    return pr ? { ok: true, value: pr } : fetchOnce(ref);
  };

  const check = async (ref: PullRequestRef): Promise<Result<PullRequestCheck>> => {
    const opened = await get(ref);
    const who = session();
    const entry = cache.get(keyOf(ref));
    if (!opened.ok) return opened;
    if (!who || !entry) return SIGNED_OUT;
    const run = cleared;
    const result = await deps.checkPullRequest(who.token, { ref, etag: entry.etag });
    if (!result.ok) return githubFailure(deps.auth, who.login, result);
    if (result.status === "unchanged") {
      return { ok: true, value: { headSha: entry.latestHead, changed: false } };
    }
    // Without an ETag yet, this check only records one: the PR was fetched moments ago.
    const changed = entry.etag !== null || result.headSha !== entry.pr.headSha;
    entry.etag = result.etag;
    entry.latestHead = result.headSha;
    if (current(who.login, run)) store(who.login, entry);
    return { ok: true, value: { headSha: result.headSha, changed } };
  };

  /** The PR's head commit on GitHub now. Leaves the stored ETag alone, so `check` still reports changes. */
  const headNow = async (token: string, ref: PullRequestRef) => {
    const entry = cache.get(keyOf(ref));
    const result = await deps.checkPullRequest(token, { ref, etag: entry?.etag ?? null });
    if (!result.ok) return result;
    return {
      ok: true as const,
      sha: result.status === "unchanged" ? entry?.latestHead : result.headSha,
    };
  };

  const fetchDiffNow = async (
    { login, token }: { login: string; token: string },
    { ref, baseSha, headSha }: PullRequest,
  ): Promise<Result<PullRequestDiff>> => {
    const at = { ref, baseSha, headSha };
    const run = cleared;
    const cached = await deps.diffs.read(login, at);
    if (cached) return { ok: true, value: cached };
    const files = await deps.fetchDiff(token, ref);
    if (!files.ok) return githubFailure(deps.auth, login, files);
    const head = await headNow(token, ref);
    if (!head.ok) return githubFailure(deps.auth, login, head);
    if (deps.auth.login() !== login || run !== cleared) return SIGNED_OUT;
    if (head.sha !== headSha) return NEW_COMMITS;
    const diff = { ...at, files: files.data };
    // The cache is only for speed, so a failed write (a full disk) doesn't matter.
    void deps.diffs.write(login, diff).catch(() => undefined);
    return { ok: true, value: diff };
  };

  const diff = async (ref: PullRequestRef): Promise<Result<PullRequestDiff>> => {
    const opened = await get(ref);
    if (!opened.ok) return opened;
    const who = session();
    if (!who) return SIGNED_OUT;
    const { baseSha, headSha } = opened.value;
    return join(diffsInFlight, `${keyOf(ref)} ${baseSha} ${headSha}`, () =>
      fetchDiffNow(who, opened.value),
    );
  };

  /** The kept PR with one file's viewed flag changed, so it reopens as GitHub has it. */
  const keepViewed = (login: string, ref: PullRequestRef, { path, viewed }: ViewedChange) => {
    const entry = cache.get(keyOf(ref));
    if (!entry?.pr.files.some((file) => file.path === path)) return;
    const files = entry.pr.files.map((file) => (file.path === path ? { ...file, viewed } : file));
    entry.pr = { ...entry.pr, files };
    store(login, entry);
  };

  const setViewed = async (
    ref: PullRequestRef,
    path: string,
    viewed: boolean,
  ): Promise<Result<void>> => {
    const opened = await get(ref);
    if (!opened.ok) return opened;
    const who = session();
    if (!who) return SIGNED_OUT;
    if (!opened.value.files.some((file) => file.path === path)) return NOT_IN_PR;
    const run = cleared;
    const change = { pullRequestId: opened.value.id, path, viewed };
    const result = await deps.setFileViewed(who.token, change);
    if (!result.ok) return githubFailure(deps.auth, who.login, result);
    if (current(who.login, run)) keepViewed(who.login, ref, change);
    return { ok: true, value: undefined };
  };

  const commitMessages = async (
    ref: PullRequestRef,
    headSha: string,
  ): Promise<Result<CommitMessages>> => {
    const who = session();
    if (!who) return SIGNED_OUT;
    const result = await deps.fetchCommitMessages(who.token, { ref, headSha });
    if (!result.ok) return githubFailure(deps.auth, who.login, result);
    return { ok: true, value: result.data };
  };

  /**
   * Fetches the timeline and keeps it with the PR it was asked for. A fetch of the PR since then
   * made a new entry, which starts without one, so the next ask fetches again.
   */
  const fetchTimelineNow = async (ref: PullRequestRef): Promise<Result<PullRequestTimeline>> => {
    const who = session();
    const entry = cache.get(keyOf(ref));
    if (!who || !entry) return SIGNED_OUT;
    const run = cleared;
    const result = await deps.fetchTimeline(who.token, ref);
    if (!result.ok) return githubFailure(deps.auth, who.login, result);
    if (!current(who.login, run)) return SIGNED_OUT;
    if (cache.get(keyOf(ref)) === entry) {
      entry.timeline = result.data;
      store(who.login, entry);
    }
    return { ok: true, value: result.data };
  };

  const timeline = async (ref: PullRequestRef): Promise<Result<PullRequestTimeline>> => {
    const opened = await get(ref);
    if (!opened.ok) return opened;
    const kept = cache.get(keyOf(ref))?.timeline;
    if (kept) return { ok: true, value: kept };
    return join(timelinesInFlight, keyOf(ref), () => fetchTimelineNow(ref));
  };

  const forget = () => {
    owner = null;
    cleared += 1;
    cache.clear();
    inFlight.clear();
    diffsInFlight.clear();
    timelinesInFlight.clear();
  };

  return { get, refresh: fetchOnce, check, diff, timeline, setViewed, commitMessages, forget };
}
