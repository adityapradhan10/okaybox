import { describe, expect, it } from "vitest";

import { countChecks, orderChecks, toChecks, type ContextNode } from "./checks.ts";
import { fetchPullRequest, toPullRequest, type PullRequestNode } from "./pullRequest.ts";
import { toThread } from "./threads.ts";

const ref = { owner: "acme", repo: "web", number: 7 };

const file = (path: string, viewerViewedState = "UNVIEWED") => ({
  path,
  additions: 3,
  deletions: 1,
  viewerViewedState,
});

const thread = (path: string, isResolved: boolean, extra: object = {}) => ({
  isResolved,
  isOutdated: false,
  path,
  line: 12,
  diffSide: "RIGHT" as const,
  comments: {
    totalCount: 3,
    nodes: [
      {
        author: { login: "li" },
        body: "Why?",
        createdAt: "2026-12-01T00:00:00Z",
        url: "https://github.com/acme/web/pull/7#r1",
      },
    ],
  },
  ...extra,
});

const node = (overrides: Partial<PullRequestNode> = {}): PullRequestNode => ({
  id: "PR_kw7",
  title: "Retry webhooks",
  body: "Body",
  url: "https://github.com/acme/web/pull/7",
  state: "OPEN",
  isDraft: false,
  additions: 10,
  deletions: 2,
  changedFiles: 2,
  headRefName: "feature",
  baseRefName: "main",
  headRefOid: "head1",
  baseRefOid: "base1",
  mergeable: "MERGEABLE",
  reviewDecision: "REVIEW_REQUIRED",
  author: { login: "dev", avatarUrl: "https://avatars.githubusercontent.com/u/9" },
  baseRef: { branchProtectionRule: null },
  closingIssuesReferences: {
    nodes: [
      { number: 4, title: "Bug", url: "u4", repository: { name: "web", owner: { login: "acme" } } },
      {
        number: 9,
        title: "Other",
        url: "u9",
        repository: { name: "api", owner: { login: "acme" } },
      },
      null,
    ],
  },
  latestOpinionatedReviews: {
    nodes: [
      {
        state: "APPROVED",
        author: { login: "a", avatarUrl: "https://avatars.githubusercontent.com/u/1" },
      },
      { state: "CHANGES_REQUESTED", author: { login: "b" } },
      { state: "CHANGES_REQUESTED", author: null },
      { state: "COMMENTED", author: { login: "c" } },
      null,
    ],
  },
  reviewRequests: { nodes: [] },
  latestReviews: { nodes: [] },
  labels: { nodes: [] },
  statusCheckRollup: null,
  commits: {
    totalCount: 140,
    nodes: [
      {
        commit: {
          oid: "c1",
          messageHeadline: "Retry once",
          committedDate: "2026-12-01T00:00:00Z",
          url: "https://github.com/acme/web/commit/c1",
          author: {
            name: "Dev",
            avatarUrl: "https://avatars.githubusercontent.com/u/9",
            user: { login: "dev" },
          },
        },
      },
      {
        commit: {
          oid: "c2",
          messageHeadline: "Fix tests",
          committedDate: "2026-12-02T00:00:00Z",
          url: "https://github.com/acme/web/commit/c2",
          author: { name: "Someone Else", avatarUrl: null, user: null },
        },
      },
      null,
    ],
  },
  reviewThreads: {
    nodes: [
      thread("a.ts", false),
      thread("a.ts", false),
      thread("b.ts", true),
      thread("c.ts", false, { comments: { totalCount: 0, nodes: [] } }),
      null,
    ],
  },
  files: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
  ...overrides,
});

describe("countChecks", () => {
  it("counts check runs and statuses together, leaving out skipped ones", () => {
    expect(
      countChecks({
        contexts: {
          checkRunCountsByState: [
            { state: "SUCCESS", count: 5 },
            { state: "NEUTRAL", count: 1 },
            { state: "SKIPPED", count: 4 },
            { state: "TIMED_OUT", count: 1 },
            { state: "IN_PROGRESS", count: 2 },
          ],
          statusContextCountsByState: [
            { state: "ERROR", count: 1 },
            { state: "EXPECTED", count: 1 },
          ],
        },
      }),
    ).toEqual({ passed: 6, failed: 2, pending: 3 });
  });

  it("is all zeros without checks", () => {
    expect(countChecks(null)).toEqual({ passed: 0, failed: 0, pending: 0 });
  });
});

const checkRun = (name: string, status: string, conclusion: string | null): ContextNode => ({
  typename: "CheckRun",
  name,
  status,
  conclusion,
  startedAt: "2026-12-01T00:00:00Z",
  completedAt: status === "COMPLETED" ? "2026-12-01T00:01:30Z" : null,
  detailsUrl: `https://github.com/acme/web/actions/runs/${name}`,
  url: `https://github.com/acme/web/runs/${name}`,
  checkSuite: { app: { name: "GitHub Actions" }, workflowRun: { workflow: { name: "CI" } } },
});

const status = (context: string, state: string): ContextNode => ({
  typename: "StatusContext",
  context,
  state,
  description: "",
  targetUrl: null,
  creator: { login: "ci-bot" },
});

describe("toChecks and orderChecks", () => {
  it("maps check runs and statuses, failing first, then running, passed and skipped", () => {
    const checks = orderChecks(
      toChecks([
        checkRun("lint", "COMPLETED", "SUCCESS"),
        checkRun("build", "IN_PROGRESS", null),
        checkRun("docs", "COMPLETED", "SKIPPED"),
        checkRun("test", "COMPLETED", "FAILURE"),
        status("deploy", "ERROR"),
        status("preview", "SUCCESS"),
        checkRun("cancelled", "COMPLETED", "CANCELLED"),
        null,
      ]),
    );
    expect(checks.map((check) => [check.name, check.state])).toEqual([
      ["cancelled", "failed"],
      ["deploy", "failed"],
      ["test", "failed"],
      ["build", "pending"],
      ["lint", "passed"],
      ["preview", "passed"],
      ["docs", "skipped"],
    ]);
  });

  it("names a check run's workflow and links its details; a status keeps its creator", () => {
    const [run, set] = toChecks([
      checkRun("lint", "COMPLETED", "NEUTRAL"),
      status("ci/x", "PENDING"),
    ]);
    expect(run).toEqual({
      name: "lint",
      source: "CI",
      state: "passed",
      description: null,
      startedAt: "2026-12-01T00:00:00Z",
      completedAt: "2026-12-01T00:01:30Z",
      url: "https://github.com/acme/web/actions/runs/lint",
    });
    expect(set).toEqual({
      name: "ci/x",
      source: "ci-bot",
      state: "pending",
      description: null,
      startedAt: null,
      completedAt: null,
      url: null,
    });
  });

  it("falls back to the app's name without a workflow", () => {
    const scan: ContextNode = {
      typename: "CheckRun",
      name: "scan",
      status: "COMPLETED",
      conclusion: "STALE",
      startedAt: null,
      completedAt: null,
      detailsUrl: null,
      url: "https://github.com/acme/web/runs/scan",
      checkSuite: { app: { name: "Scanner" }, workflowRun: null },
    };
    const [run] = toChecks([scan]);
    expect(run).toMatchObject({
      source: "Scanner",
      state: "skipped",
      url: "https://github.com/acme/web/runs/scan",
    });
  });
});

describe("toPullRequest", () => {
  const pr = toPullRequest(node(), ref, {
    files: [file("a.ts", "VIEWED"), file("b.ts", "DISMISSED")],
  });

  it("maps the header fields", () => {
    expect(pr).toMatchObject({
      ref,
      id: "PR_kw7",
      title: "Retry webhooks",
      author: "dev",
      authorAvatar: "https://avatars.githubusercontent.com/u/9",
      state: "open",
      baseRef: "main",
      headRef: "feature",
      headSha: "head1",
      additions: 10,
      deletions: 2,
      changedFiles: 2,
    });
  });

  it("lists unresolved threads with their first comment and reply count", () => {
    expect(pr.merge.unresolvedThreads).toHaveLength(2);
    expect(pr.merge.unresolvedThreads[0]).toEqual({
      author: "li",
      path: "a.ts",
      line: 12,
      side: "RIGHT",
      resolved: false,
      outdated: false,
      body: "Why?",
      createdAt: "2026-12-01T00:00:00Z",
      replies: 2,
      firstReplies: [],
      url: "https://github.com/acme/web/pull/7#r1",
    });
  });

  it("keeps a thread comment's markdown, with plain line ends", () => {
    const body = "Nit.\r\n\r\n```suggestion\r\nline 5!\r\n```";
    const comment = { author: null, body, createdAt: "2026-12-01T00:00:00Z", url: "u" };
    const shown = toThread({
      ...thread("a.ts", false),
      comments: { totalCount: 1, nodes: [comment] },
    });
    expect(shown?.body).toBe("Nit.\n\n```suggestion\nline 5!\n```");
    expect(shown?.author).toBe("ghost");
  });

  it("lists the newest commits, with a login or else the commit's name", () => {
    expect(pr.commitCount).toBe(140);
    expect(pr.commits).toEqual([
      {
        sha: "c1",
        headline: "Retry once",
        author: "dev",
        avatarUrl: "https://avatars.githubusercontent.com/u/9",
        committedAt: "2026-12-01T00:00:00Z",
        url: "https://github.com/acme/web/commit/c1",
      },
      {
        sha: "c2",
        headline: "Fix tests",
        author: "Someone Else",
        avatarUrl: "",
        committedAt: "2026-12-02T00:00:00Z",
        url: "https://github.com/acme/web/commit/c2",
      },
    ]);
  });

  it.each([
    [{ state: "OPEN", isDraft: true }, "draft"],
    [{ state: "MERGED", isDraft: false }, "merged"],
    [{ state: "CLOSED", isDraft: true }, "closed"],
  ])("reads %o as %s", (fields, state) => {
    expect(toPullRequest(node(fields), ref, { files: [] }).state).toBe(state);
  });

  it("counts approvals, with who approved, and who requested changes", () => {
    expect(pr.merge.approvedBy).toEqual([
      { login: "a", avatarUrl: "https://avatars.githubusercontent.com/u/1" },
    ]);
    expect(pr.merge).toMatchObject({
      approvals: 1,
      changesRequested: ["b", "ghost"],
      conflicts: false,
      required: { reviewRequired: true },
    });
  });

  it("labels linked issues in other repos with their repo", () => {
    expect(pr.linkedIssues.map((issue) => issue.label)).toEqual(["#4", "acme/api#9"]);
  });

  it("marks only VIEWED files viewed, and counts unresolved threads per file", () => {
    expect(pr.files).toEqual([
      { path: "a.ts", additions: 3, deletions: 1, viewed: true, threads: 2 },
      { path: "b.ts", additions: 3, deletions: 1, viewed: false, threads: 0 },
    ]);
  });

  it.each([
    ["CONFLICTING", true],
    ["UNKNOWN", null],
  ])("reads mergeable %s as conflicts %s", (mergeable, conflicts) => {
    expect(toPullRequest(node({ mergeable }), ref, { files: [] }).merge.conflicts).toBe(conflicts);
  });

  it("uses the base branch's required approvals when the viewer can read them", () => {
    const protectedNode = node({
      baseRef: { branchProtectionRule: { requiredApprovingReviewCount: 2 } },
    });
    expect(toPullRequest(protectedNode, ref, { files: [] }).merge.required).toBe(2);
  });

  it("names a deleted author ghost", () => {
    expect(toPullRequest(node({ author: null }), ref, { files: [] })).toMatchObject({
      author: "ghost",
      authorAvatar: "",
    });
  });
});

const page = (nodes: ContextNode[], endCursor: string | null) => ({
  pageInfo: { hasNextPage: endCursor !== null, endCursor },
  checkRunCountsByState: [],
  statusContextCountsByState: [],
  nodes,
});

const answer = (pullRequest: unknown) =>
  new Response(JSON.stringify({ data: { repository: { pullRequest } } }));

describe("fetchPullRequest", () => {
  it("fetches the detail, then the rest of the files page by page", async () => {
    const cursors: unknown[] = [];
    const fetchFn: typeof fetch = async (_url, init) => {
      const { variables } = JSON.parse(String(init?.body)) as { variables: { cursor?: string } };
      cursors.push(variables.cursor);
      if (variables.cursor === undefined) {
        return answer(
          node({
            files: { pageInfo: { hasNextPage: true, endCursor: "p1" }, nodes: [file("a.ts")] },
          }),
        );
      }
      const last = variables.cursor === "p2";
      return answer({
        files: {
          pageInfo: { hasNextPage: !last, endCursor: last ? null : "p2" },
          nodes: [file(`${variables.cursor}.ts`), null],
        },
      });
    };
    const result = await fetchPullRequest("t", ref, fetchFn);
    expect(cursors).toEqual([undefined, "p1", "p2"]);
    expect(result.ok && result.data.files.map((f) => f.path)).toEqual(["a.ts", "p1.ts", "p2.ts"]);
  });

  it("fetches the checks past the first 100, and orders them all", async () => {
    const cursors: unknown[] = [];
    const fetchFn: typeof fetch = async (_url, init) => {
      const { variables } = JSON.parse(String(init?.body)) as { variables: { cursor?: string } };
      cursors.push(variables.cursor);
      if (variables.cursor === undefined) {
        const contexts = page([checkRun("a", "COMPLETED", "SUCCESS")], "c1");
        return answer(node({ statusCheckRollup: { contexts } }));
      }
      const contexts = page([checkRun("b", "COMPLETED", "FAILURE")], null);
      return answer({ statusCheckRollup: { contexts } });
    };
    const result = await fetchPullRequest("t", ref, fetchFn);
    expect(cursors).toEqual([undefined, "c1"]);
    expect(result.ok && result.data.merge.checkRuns.map((check) => check.name)).toEqual(["b", "a"]);
  });

  it("keeps the checks it read when the head moved while paging them", async () => {
    let calls = 0;
    const fetchFn: typeof fetch = async () => {
      calls += 1;
      if (calls > 1) return answer({ statusCheckRollup: null });
      const contexts = {
        pageInfo: { hasNextPage: true, endCursor: "c1" },
        checkRunCountsByState: [],
        statusContextCountsByState: [],
        nodes: [checkRun("a", "COMPLETED", "SUCCESS")],
      };
      return answer(node({ statusCheckRollup: { contexts } }));
    };
    const result = await fetchPullRequest("t", ref, fetchFn);
    expect(result.ok && result.data.merge.checkRuns).toHaveLength(1);
  });

  it("passes a failure while paging checks on", async () => {
    let calls = 0;
    const fetchFn: typeof fetch = async () => {
      calls += 1;
      if (calls > 1) return new Response("", { status: 502 });
      const contexts = {
        pageInfo: { hasNextPage: true, endCursor: "c1" },
        checkRunCountsByState: [],
        statusContextCountsByState: [],
        nodes: [],
      };
      return answer(node({ statusCheckRollup: { contexts } }));
    };
    expect(await fetchPullRequest("t", ref, fetchFn)).toMatchObject({ ok: false, kind: "failed" });
  });

  it("says when the PR can't be found", async () => {
    const result = await fetchPullRequest("t", ref, async () => answer(null));
    expect(result).toMatchObject({ ok: false, kind: "failed" });
  });

  it("passes GitHub's failure on", async () => {
    const result = await fetchPullRequest("t", ref, async () => new Response("", { status: 401 }));
    expect(result).toMatchObject({ ok: false, kind: "unauthorized" });
  });

  it.each([
    ["a missing PR", async () => answer(null)],
    ["a failure", async () => new Response("", { status: 502 })],
  ])("stops at %s while paging files", async (_case, later) => {
    let calls = 0;
    const fetchFn: typeof fetch = async () => {
      calls += 1;
      if (calls > 1) return later();
      return answer(
        node({ files: { pageInfo: { hasNextPage: true, endCursor: "p1" }, nodes: [] } }),
      );
    };
    expect(await fetchPullRequest("t", ref, fetchFn)).toMatchObject({ ok: false, kind: "failed" });
  });
});
