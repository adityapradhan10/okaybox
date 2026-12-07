import type {
  FilePatch,
  PullRequest,
  PullRequestDiff,
  PullRequestRef,
  PullRequestTimeline,
} from "@okaybox/contracts";
import type {
  CommitMessages,
  GraphqlResult,
  PullRequestCheckResult,
  ViewedChange,
} from "@okaybox/source-control-github";
import { describe, expect, it, vi } from "vitest";

import type { StoredPullRequest } from "./prCache.ts";
import { createPullRequestService } from "./pullRequestService.ts";

const ref: PullRequestRef = { owner: "acme", repo: "web", number: 7 };

const pr = (headSha = "h1"): PullRequest => ({
  ref,
  id: "PR_1",
  title: "t",
  body: "",
  author: "dev",
  authorAvatar: "",
  state: "open",
  commits: [],
  commitCount: 0,
  url: "u",
  baseRef: "main",
  headRef: "feature",
  baseSha: "b1",
  headSha,
  isDraft: false,
  additions: 0,
  deletions: 0,
  changedFiles: 0,
  merge: {
    checks: { passed: 0, failed: 0, pending: 0 },
    unresolvedThreads: [],
    checkRuns: [],
    approvedBy: [],
    changesRequested: [],
    conflicts: false,
    approvals: 0,
    required: { reviewRequired: false },
  },
  linkedIssues: [],
  files: [],
  threads: [],
  reviewers: [],
  labels: [],
});

const history: PullRequestTimeline = {
  items: [{ kind: "opened", at: "2026-12-01T00:00:00Z", actor: { login: "dev", avatarUrl: "" } }],
  earlier: 0,
};

const files: FilePatch[] = [{ path: "a.ts", patch: "@@", tooLarge: false }];
const diffAt = (headSha = "h1"): PullRequestDiff => ({ ref, baseSha: "b1", headSha, files });

interface Options {
  fetch?: () => Promise<GraphqlResult<PullRequest>>;
  checks?: PullRequestCheckResult[];
  /** Answers every check, to hold one open. */
  check?: () => Promise<PullRequestCheckResult>;
  diff?: () => Promise<GraphqlResult<FilePatch[]>>;
  stored?: PullRequestDiff;
  /** PRs on disk, by login. */
  disk?: Record<string, StoredPullRequest>;
  /** Holds each disk read open. */
  read?: () => Promise<void>;
  /** Answers every viewed mark. */
  mark?: () => Promise<GraphqlResult<void>>;
  /** Answers every commit messages fetch. */
  commits?: () => Promise<GraphqlResult<CommitMessages>>;
  /** Answers every timeline fetch. */
  timeline?: () => Promise<GraphqlResult<PullRequestTimeline>>;
}

function setup(options: Options = {}) {
  const state = {
    login: "octo" as string | null,
    fetches: 0,
    etags: [] as Array<string | null>,
    rejected: 0,
    diffFetches: 0,
    written: [] as PullRequestDiff[],
    kept: [] as Array<[string, StoredPullRequest]>,
    marks: [] as ViewedChange[],
    commitRequests: [] as Array<{ ref: PullRequestRef; headSha: string }>,
    timelineFetches: 0,
  };
  const checks = [...(options.checks ?? [])];
  const service = createPullRequestService({
    auth: {
      token: () => (state.login ? "tok" : null),
      login: () => state.login,
      rejectToken: async () => {
        state.rejected += 1;
      },
    },
    fetchPullRequest: async () => {
      state.fetches += 1;
      return options.fetch ? options.fetch() : { ok: true, data: pr() };
    },
    checkPullRequest: async (_token, request) => {
      state.etags.push(request.etag);
      if (options.check) return options.check();
      return checks.shift() ?? { ok: true, status: "unchanged" };
    },
    fetchTimeline: async () => {
      state.timelineFetches += 1;
      return options.timeline ? options.timeline() : { ok: true, data: history };
    },
    fetchDiff: async () => {
      state.diffFetches += 1;
      return options.diff ? options.diff() : { ok: true, data: files };
    },
    setFileViewed: async (_token, change) => {
      state.marks.push(change);
      return options.mark ? options.mark() : { ok: true, data: undefined };
    },
    fetchCommitMessages: async (_token, request) => {
      state.commitRequests.push(request);
      return options.commits
        ? options.commits()
        : { ok: true, data: { messages: ["One"], omitted: 0 } };
    },
    diffs: {
      read: async () => options.stored ?? null,
      write: async (_login, diff) => {
        state.written.push(diff);
        throw new Error("disk full");
      },
    },
    prs: {
      read: async (login) => {
        await options.read?.();
        return options.disk?.[login] ?? null;
      },
      write: async (login, entry) => {
        state.kept.push([login, structuredClone(entry)]);
        throw new Error("disk full");
      },
    },
  });
  return { state, service };
}

const changed = (headSha: string, etag: string): PullRequestCheckResult => ({
  ok: true,
  status: "changed",
  headSha,
  etag,
});

describe("pull request service", () => {
  it("fetches a PR once, then opens it from the cache", async () => {
    const { state, service } = setup();
    expect(await service.get(ref)).toEqual({ ok: true, value: pr() });
    expect(await service.get(ref)).toEqual({ ok: true, value: pr() });
    expect(state.fetches).toBe(1);
  });

  it("joins a fetch already running for the same PR", async () => {
    const { state, service } = setup();
    await Promise.all([service.get(ref), service.get(ref), service.refresh(ref)]);
    expect(state.fetches).toBe(1);
  });

  it("fetches again on refresh", async () => {
    const { state, service } = setup();
    await service.get(ref);
    await service.refresh(ref);
    expect(state.fetches).toBe(2);
  });

  it("records an ETag on the first check, then sends it", async () => {
    const { state, service } = setup({ checks: [changed("h1", "e1")] });
    expect(await service.check(ref)).toEqual({
      ok: true,
      value: { headSha: "h1", changed: false },
    });
    expect(await service.check(ref)).toEqual({
      ok: true,
      value: { headSha: "h1", changed: false },
    });
    expect(state.etags).toEqual([null, "e1"]);
  });

  it("reports new commits and other changes after the first check", async () => {
    const { service } = setup({ checks: [changed("h1", "e1"), changed("h1", "e2")] });
    await service.check(ref);
    expect(await service.check(ref)).toEqual({ ok: true, value: { headSha: "h1", changed: true } });
    const moved = setup({ checks: [changed("h2", "e1")] });
    expect(await moved.service.check(ref)).toEqual({
      ok: true,
      value: { headSha: "h2", changed: true },
    });
  });

  it("keeps reporting new commits until the PR is fetched again", async () => {
    const { service } = setup({ checks: [changed("h1", "e1"), changed("h2", "e2")] });
    await service.check(ref);
    await service.check(ref);
    expect(await service.check(ref)).toEqual({
      ok: true,
      value: { headSha: "h2", changed: false },
    });
  });

  it("keeps the ETag across a refresh", async () => {
    const { state, service } = setup({ checks: [changed("h1", "e1")] });
    await service.check(ref);
    await service.refresh(ref);
    await service.check(ref);
    expect(state.etags).toEqual([null, "e1"]);
  });

  it("drops the previous viewer's PRs", async () => {
    const { state, service } = setup();
    await service.get(ref);
    state.login = "bob";
    await service.get(ref);
    expect(state.fetches).toBe(2);
  });

  it("refuses when nobody is signed in", async () => {
    const { state, service } = setup();
    state.login = null;
    for (const call of [
      service.get(ref),
      service.refresh(ref),
      service.check(ref),
      service.diff(ref),
    ]) {
      expect(await call).toMatchObject({ ok: false, error: { code: "signed_out" } });
    }
  });

  it("ignores an answer for a viewer who signed out meanwhile", async () => {
    let finish: ((value: GraphqlResult<PullRequest>) => void) | undefined;
    const { state, service } = setup({ fetch: () => new Promise((r) => (finish = r)) });
    const opening = service.get(ref);
    await vi.waitFor(() => expect(finish).toBeDefined());
    state.login = "bob";
    finish?.({ ok: true, data: pr() });
    expect(await opening).toMatchObject({ ok: false, error: { code: "signed_out" } });
  });

  it("sends the viewer back to sign-in when GitHub rejects the token", async () => {
    const { state, service } = setup({
      fetch: async () => ({ ok: false, kind: "unauthorized", message: "" }),
    });
    expect(await service.get(ref)).toMatchObject({ ok: false, error: { code: "signed_out" } });
    expect(state.rejected).toBe(1);
  });

  it.each([
    ["rate_limited", "rate_limited"],
    ["failed", "github_error"],
  ] as const)("reports a %s check as %s", async (kind, code) => {
    const { service } = setup({ checks: [{ ok: false, kind, message: "nope", retryAt: null }] });
    expect(await service.check(ref)).toEqual({ ok: false, error: { code, message: "nope" } });
  });

  it("doesn't check a PR it couldn't open", async () => {
    const { state, service } = setup({
      fetch: async () => ({ ok: false, kind: "failed", message: "gone" }),
    });
    expect(await service.check(ref)).toMatchObject({ ok: false, error: { code: "github_error" } });
    expect(state.etags).toEqual([]);
  });
});

const kept = (etag: string | null, latestHead = "h1"): StoredPullRequest => ({
  pr: pr(),
  etag,
  latestHead,
});

describe("on disk", () => {
  it("opens a PR kept from an earlier launch, then checks it with its ETag", async () => {
    const { state, service } = setup({ disk: { octo: kept("e0", "h2") } });
    expect(await service.get(ref)).toEqual({ ok: true, value: pr() });
    expect(await service.check(ref)).toEqual({
      ok: true,
      value: { headSha: "h2", changed: false },
    });
    expect(state).toMatchObject({ fetches: 0, etags: ["e0"] });
  });

  it("reports what changed since the kept ETag", async () => {
    const { service } = setup({ disk: { octo: kept("e0") }, checks: [changed("h1", "e1")] });
    expect(await service.check(ref)).toEqual({ ok: true, value: { headSha: "h1", changed: true } });
  });

  it("fetches a PR kept before its first check, so changes since aren't missed", async () => {
    const { state, service } = setup({ disk: { octo: kept(null) } });
    expect(await service.get(ref)).toEqual({ ok: true, value: pr() });
    expect(state.fetches).toBe(1);
  });

  it("keeps each fetch and each new ETag, and never another viewer's PR", async () => {
    const { state, service } = setup({ disk: { bob: kept("e0") }, checks: [changed("h2", "e1")] });
    await service.check(ref);
    expect(state.fetches).toBe(1);
    expect(state.kept).toEqual([
      ["octo", kept(null)],
      ["octo", kept("e1", "h2")],
    ]);
  });

  it("prefers a fetch that landed while the disk was read", async () => {
    const { promise, resolve: release } = Promise.withResolvers<void>();
    const { service } = setup({ disk: { octo: kept("e0", "h2") }, read: () => promise });
    const opening = service.get(ref);
    await service.refresh(ref);
    release();
    await opening;
    expect(await service.check(ref)).toEqual({
      ok: true,
      value: { headSha: "h1", changed: false },
    });
  });

  it("never keeps a PR fetched before local data was cleared", async () => {
    let finish: ((value: GraphqlResult<PullRequest>) => void) | undefined;
    const { state, service } = setup({ fetch: () => new Promise((r) => (finish = r)) });
    const fetching = service.get(ref);
    await vi.waitFor(() => expect(finish).toBeDefined());
    service.forget();
    finish?.({ ok: true, data: pr() });
    expect(await fetching).toMatchObject({ ok: false, error: { code: "signed_out" } });
    expect(state.kept).toEqual([]);
  });

  it("drops a PR read from disk while local data was cleared", async () => {
    const { promise, resolve: release } = Promise.withResolvers<void>();
    const { state, service } = setup({ disk: { octo: kept("e0", "h2") }, read: () => promise });
    const opening = service.get(ref);
    service.forget();
    release();
    await opening;
    // Signed in again meanwhile: fetched fresh, not the copy that was deleted.
    expect(state.fetches).toBe(1);
    expect(state.kept).toEqual([["octo", kept(null)]]);
  });

  it("doesn't keep a new ETag found after local data was cleared", async () => {
    let answer: ((value: PullRequestCheckResult) => void) | undefined;
    const { state, service } = setup({ check: () => new Promise((r) => (answer = r)) });
    await service.get(ref);
    state.kept = [];
    const checking = service.check(ref);
    await vi.waitFor(() => expect(answer).toBeDefined());
    service.forget();
    answer?.(changed("h1", "e1"));
    await checking;
    expect(state.kept).toEqual([]);
  });
});

describe("diff", () => {
  it("fetches once for two callers, and stores it with its commits", async () => {
    const { state, service } = setup({ checks: [changed("h1", "e1")] });
    const [first, second] = await Promise.all([service.diff(ref), service.diff(ref)]);
    expect(first).toEqual({ ok: true, value: diffAt() });
    expect(second).toBe(first);
    expect(state).toMatchObject({ diffFetches: 1, written: [diffAt()] });
  });

  it("uses the stored diff without asking GitHub", async () => {
    const { state, service } = setup({ stored: diffAt() });
    expect(await service.diff(ref)).toEqual({ ok: true, value: diffAt() });
    expect(state).toMatchObject({ diffFetches: 0, etags: [] });
  });

  it("refuses a diff that may belong to newer commits", async () => {
    const { state, service } = setup({ checks: [changed("h2", "e1")] });
    expect(await service.diff(ref)).toMatchObject({
      ok: false,
      error: { message: "This PR has new commits. Reload it to see the diff." },
    });
    expect(state.written).toEqual([]);
  });

  it("doesn't hide a change from the next check", async () => {
    const { state, service } = setup({
      checks: [changed("h1", "e1"), changed("h1", "e2"), changed("h1", "e2")],
    });
    await service.check(ref);
    await service.diff(ref);
    expect(await service.check(ref)).toEqual({ ok: true, value: { headSha: "h1", changed: true } });
    expect(state.etags).toEqual([null, "e1", "e1"]);
  });

  it("refuses when a 304 confirms commits newer than the ones shown", async () => {
    const { service } = setup({ checks: [changed("h2", "e1")] });
    await service.check(ref);
    expect(await service.diff(ref)).toMatchObject({ ok: false, error: { code: "github_error" } });
  });

  it("reports a failed fetch, a failed check and a PR that won't open", async () => {
    const failed = { ok: false, kind: "failed", message: "nope" } as const;
    const error = { ok: false, error: { code: "github_error", message: "nope" } };
    expect(await setup({ diff: async () => failed }).service.diff(ref)).toEqual(error);
    expect(await setup({ checks: [failed] }).service.diff(ref)).toEqual(error);
    expect(await setup({ fetch: async () => failed }).service.diff(ref)).toEqual(error);
  });

  it("never writes a diff that was being fetched when local data was cleared", async () => {
    let finish: ((value: GraphqlResult<FilePatch[]>) => void) | undefined;
    const { state, service } = setup({
      diff: () => new Promise((resolve) => (finish = resolve)),
      checks: [changed("h1", "e1")],
    });
    const loading = service.diff(ref);
    await vi.waitFor(() => expect(finish).toBeDefined());
    service.forget();
    finish?.({ ok: true, data: files });
    expect(await loading).toMatchObject({ ok: false, error: { code: "signed_out" } });
    expect(state.written).toEqual([]);
  });
});

const withFile = (): PullRequest => ({
  ...pr(),
  files: [{ path: "a.ts", additions: 1, deletions: 0, viewed: false, threads: 0 }],
});

const fetch = async (): Promise<GraphqlResult<PullRequest>> => ({ ok: true, data: withFile() });

describe("viewed marks", () => {
  it("sends the PR's node id, then keeps the flag in memory and on disk", async () => {
    const { state, service } = setup({ fetch });
    expect(await service.setViewed(ref, "a.ts", true)).toEqual({ ok: true, value: undefined });
    expect(state.marks).toEqual([{ pullRequestId: "PR_1", path: "a.ts", viewed: true }]);
    const opened = await service.get(ref);
    expect(opened.ok && opened.value.files[0]?.viewed).toBe(true);
    expect(state.kept.at(-1)?.[1].pr.files[0]?.viewed).toBe(true);
    expect(state.fetches).toBe(1);
  });

  it("refuses a file that isn't in the PR without asking GitHub", async () => {
    const { state, service } = setup({ fetch });
    const result = await service.setViewed(ref, "b.ts", true);
    expect(result.ok || result.error.code).toBe("invalid_input");
    expect(state.marks).toEqual([]);
  });

  it("reports a refusal and keeps the flag as it was", async () => {
    const { service } = setup({
      fetch,
      mark: async () => ({ ok: false, kind: "failed", message: "GitHub answered 502." }),
    });
    const result = await service.setViewed(ref, "a.ts", true);
    expect(result.ok || result.error).toEqual({
      code: "github_error",
      message: "GitHub answered 502.",
    });
    const opened = await service.get(ref);
    expect(opened.ok && opened.value.files[0]?.viewed).toBe(false);
  });

  it("doesn't keep a mark that landed after local data was cleared", async () => {
    const { promise: held, resolve: answer } = Promise.withResolvers<void>();
    const { state, service } = setup({
      fetch,
      mark: async () => {
        await held;
        return { ok: true, data: undefined };
      },
    });
    await service.get(ref);
    const marking = service.setViewed(ref, "a.ts", true);
    await vi.waitFor(() => expect(state.marks).toHaveLength(1));
    const keptBefore = state.kept.length;
    service.forget();
    answer();
    await marking;
    expect(state.kept).toHaveLength(keptBefore);
  });

  it("refuses when nobody is signed in", async () => {
    const { state, service } = setup({ fetch });
    state.login = null;
    const result = await service.setViewed(ref, "a.ts", true);
    expect(result.ok || result.error.code).toBe("signed_out");
  });
});

describe("commit messages", () => {
  it("fetches them for the head asked for, every time", async () => {
    const { state, service } = setup();
    const expected = { ok: true, value: { messages: ["One"], omitted: 0 } };
    expect(await service.commitMessages(ref, "h1")).toEqual(expected);
    expect(await service.commitMessages(ref, "h1")).toEqual(expected);
    expect(state.commitRequests).toEqual([
      { ref, headSha: "h1" },
      { ref, headSha: "h1" },
    ]);
  });

  it("reports a failure, and refuses when nobody is signed in", async () => {
    const { state, service } = setup({
      commits: async () => ({ ok: false, kind: "unauthorized", message: "" }),
    });
    expect(await service.commitMessages(ref, "h1")).toMatchObject({
      ok: false,
      error: { code: "signed_out" },
    });
    expect(state.rejected).toBe(1);
    state.login = null;
    const result = await service.commitMessages(ref, "h1");
    expect(result.ok || result.error.code).toBe("signed_out");
    expect(state.commitRequests).toHaveLength(1);
  });
});

describe("timeline", () => {
  it("fetches it once, keeps it with the PR on disk, and again after the PR is fetched", async () => {
    const { state, service } = setup();
    expect(await service.timeline(ref)).toEqual({ ok: true, value: history });
    expect(await service.timeline(ref)).toEqual({ ok: true, value: history });
    expect(state.timelineFetches).toBe(1);
    expect(state.kept.at(-1)?.[1].timeline).toEqual(history);
    await service.refresh(ref);
    await service.timeline(ref);
    expect(state.timelineFetches).toBe(2);
  });

  it("asks GitHub once for two asks at the same time", async () => {
    const { state, service } = setup();
    await service.get(ref);
    await Promise.all([service.timeline(ref), service.timeline(ref)]);
    expect(state.timelineFetches).toBe(1);
  });

  it("opens from the copy on disk without asking GitHub", async () => {
    const disk = { octo: { pr: pr(), etag: "e1", latestHead: "h1", timeline: history } };
    const { state, service } = setup({ disk });
    expect(await service.timeline(ref)).toEqual({ ok: true, value: history });
    expect(state.timelineFetches).toBe(0);
  });

  it("reports a failure and keeps nothing, and refuses when nobody is signed in", async () => {
    const { state, service } = setup({
      timeline: async () => ({ ok: false, kind: "failed", message: "GitHub answered 502." }),
    });
    expect(await service.timeline(ref)).toMatchObject({
      ok: false,
      error: { message: "GitHub answered 502." },
    });
    expect(state.kept.some(([, entry]) => entry.timeline)).toBe(false);
    state.login = null;
    expect(await service.timeline(ref)).toMatchObject({ ok: false, error: { code: "signed_out" } });
  });

  it("doesn't keep a timeline that landed after local data was cleared", async () => {
    const landed = Promise.withResolvers<GraphqlResult<PullRequestTimeline>>();
    const { state, service } = setup({ timeline: () => landed.promise });
    await service.get(ref);
    const asked = service.timeline(ref);
    await vi.waitFor(() => expect(state.timelineFetches).toBe(1));
    service.forget();
    landed.resolve({ ok: true, data: history });
    expect(await asked).toMatchObject({ ok: false, error: { code: "signed_out" } });
    expect(state.kept.some(([, entry]) => entry.timeline)).toBe(false);
  });
});
