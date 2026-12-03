import { describe, expect, it } from "vitest";

import { fetchInbox, toInboxItem } from "./inbox.ts";
import { fetchViewerOrgs } from "./viewerOrgs.ts";

const pr = (number: number, requestedDay: string, overrides: object = {}) => ({
  number,
  title: `PR ${number}`,
  url: `https://github.com/acme/web/pull/${number}`,
  isDraft: false,
  createdAt: "2026-11-01T00:00:00Z",
  additions: 10,
  deletions: 2,
  changedFiles: 3,
  headRefOid: "abc123",
  author: { typename: "User", login: "dev" },
  repository: { name: "web", owner: { login: "acme" } },
  statusCheckRollup: { state: "SUCCESS" },
  timelineItems: {
    nodes: [
      {
        typename: "ReviewRequestedEvent",
        createdAt: `2026-11-${requestedDay}T00:00:00Z`,
        requestedReviewer: { typename: "User", login: "octo" },
      },
    ],
  },
  ...overrides,
});

const page = (nodes: unknown[], endCursor: string | null, errors?: unknown[]) =>
  new Response(
    JSON.stringify({
      data: { search: { pageInfo: { hasNextPage: endCursor !== null, endCursor }, nodes } },
      errors,
    }),
  );

const restricted = (org: string) =>
  `Although you appear to have the correct authorization credentials, the \`${org}\` organization has enabled OAuth App access restrictions, meaning that data access to third-parties is limited.`;
const SAML =
  "Resource protected by organization SAML enforcement. You must grant your OAuth token access to this organization.";

const ready = (at: string) => ({ typename: "ReadyForReviewEvent", createdAt: at });
const own = (nodes: unknown[]) =>
  toInboxItem(pr(1, "05", { viewerDidAuthor: true, timelineItems: { nodes } }), new Set());

const at = (day: string) => `2026-11-${day}T00:00:00Z`;
const assign = (typename: string, day: string, login: string) => ({
  typename,
  createdAt: at(day),
  assignee: { typename: "User", login },
});

describe("toInboxItem", () => {
  it("maps a pull request to an inbox item", () => {
    expect(toInboxItem(pr(7, "05"), new Set(["user:octo"]))).toEqual({
      ref: { owner: "acme", repo: "web", number: 7 },
      title: "PR 7",
      author: "dev",
      authorIsBot: false,
      url: "https://github.com/acme/web/pull/7",
      isDraft: false,
      headSha: "abc123",
      additions: 10,
      deletions: 2,
      changedFiles: 3,
      checks: "success",
      own: false,
      requestedAt: "2026-11-05T00:00:00Z",
      requestedAtApproximate: false,
      updatedAt: "2026-11-01T00:00:00Z",
      reviewDecision: null,
      reviewers: ["octo"],
      assignees: [],
    });
  });

  it("reads the review decision, the reviews still requested and who is assigned", () => {
    const item = toInboxItem(
      pr(7, "05", {
        reviewDecision: "CHANGES_REQUESTED",
        updatedAt: at("09"),
        timelineItems: {
          nodes: [
            {
              typename: "ReviewRequestedEvent",
              createdAt: at("02"),
              requestedReviewer: { typename: "Team", slug: "web", organization: { login: "acme" } },
            },
            {
              typename: "ReviewRequestRemovedEvent",
              createdAt: at("03"),
              requestedReviewer: { typename: "User", login: "gone" },
            },
            assign("AssignedEvent", "02", "ana"),
            assign("AssignedEvent", "03", "bo"),
            assign("UnassignedEvent", "04", "ana"),
          ],
        },
      }),
      new Set(["user:octo"]),
    );
    expect(item).toMatchObject({
      updatedAt: at("09"),
      reviewDecision: "changes_requested",
      reviewers: ["acme/web"],
      assignees: ["bo"],
    });
  });

  it("times the viewer's own PR from when it was last marked ready, or else opened", () => {
    expect(own([ready("2026-11-03T00:00:00Z"), ready("2026-11-04T00:00:00Z")])).toMatchObject({
      own: true,
      requestedAt: "2026-11-04T00:00:00Z",
      requestedAtApproximate: false,
    });
    expect(own([null])).toMatchObject({ own: true, requestedAt: "2026-11-01T00:00:00Z" });
  });

  it("leaves ready-for-review events out of review requests", () => {
    const node = pr(1, "05", {
      timelineItems: {
        nodes: [
          { typename: "ReadyForReviewEvent", createdAt: "2026-11-07T00:00:00Z" },
          {
            typename: "ReviewRequestedEvent",
            createdAt: "2026-11-06T00:00:00Z",
            requestedReviewer: { typename: "User", login: "octo" },
          },
        ],
      },
    });
    expect(toInboxItem(node, new Set(["user:octo"]))?.requestedAt).toBe("2026-11-06T00:00:00Z");
  });

  it.each([
    ["FAILURE", "failure"],
    ["ERROR", "failure"],
    ["PENDING", "pending"],
    ["EXPECTED", "pending"],
  ])("maps checks %s to %s", (state, checks) => {
    expect(toInboxItem(pr(1, "05", { statusCheckRollup: { state } }), new Set())?.checks).toBe(
      checks,
    );
  });

  it("handles no checks, a bot author and a deleted author", () => {
    const bot = toInboxItem(
      pr(1, "05", { statusCheckRollup: null, author: { typename: "Bot", login: "deps" } }),
      new Set(),
    );
    expect(bot).toMatchObject({ checks: "none", authorIsBot: true, author: "deps" });
    expect(toInboxItem(pr(1, "05", { author: null }), new Set())?.author).toBe("ghost");
  });

  it("reads team requests and removals from the timeline", () => {
    const node = pr(1, "05", {
      timelineItems: {
        nodes: [
          null,
          {
            typename: "ReviewRequestedEvent",
            createdAt: "2026-11-08T00:00:00Z",
            requestedReviewer: { typename: "Team", slug: "web", organization: { login: "acme" } },
          },
          {
            typename: "ReviewRequestRemovedEvent",
            createdAt: "2026-11-09T00:00:00Z",
            requestedReviewer: { typename: "Mannequin" },
          },
        ],
      },
    });
    expect(toInboxItem(node, new Set(["team:acme/web"]))?.requestedAt).toBe("2026-11-08T00:00:00Z");
  });

  it("drops nodes that aren't pull requests", () => {
    expect(toInboxItem(null, new Set())).toBeNull();
    expect(toInboxItem({}, new Set())).toBeNull();
  });
});

describe("fetchInbox", () => {
  it("asks for review requests and the viewer's own PRs in one advanced search", async () => {
    let query = "";
    const fetchFn: typeof fetch = async (_url, init) => {
      query = JSON.parse(String(init?.body)).query;
      return page([], null);
    };
    await fetchInbox("t", { login: "octo", teams: [] }, fetchFn);
    expect(query).toContain("type: ISSUE_ADVANCED");
    expect(query).toContain('"is:pr is:open archived:false (review-requested:@me OR author:@me)"');
    expect(query).toContain("viewerDidAuthor");
  });

  it("fetches every page in turn and sorts the oldest request first", async () => {
    const cursors: unknown[] = [];
    const pages = [page([pr(1, "09"), null], "c1"), page([pr(2, "03")], null)];
    const fetchFn: typeof fetch = async (_url, init) => {
      cursors.push(JSON.parse(String(init?.body)).variables.cursor);
      return pages.shift() ?? page([], null);
    };
    const result = await fetchInbox("t", { login: "octo", teams: [] }, fetchFn);
    expect(result.ok && result.items.map((i) => i.ref.number)).toEqual([2, 1]);
    expect(cursors).toEqual([null, "c1"]);
  });

  it("lists the viewer's own PRs after their review requests, newest update first", async () => {
    const mine = (number: number, updatedAt: string) =>
      pr(number, "01", { viewerDidAuthor: true, updatedAt, timelineItems: { nodes: [] } });
    const nodes = [mine(1, "2026-11-02T00:00:00Z"), pr(2, "09"), mine(3, "2026-11-08T00:00:00Z")];
    const result = await fetchInbox("t", { login: "octo", teams: [] }, async () =>
      page(nodes, null),
    );
    expect(result.ok && result.items.map((i) => i.ref.number)).toEqual([2, 3, 1]);
  });

  it("stops at the first failed page", async () => {
    const result = await fetchInbox(
      "t",
      { login: "octo", teams: [] },
      async () => new Response("{}", { status: 401 }),
    );
    expect(result).toMatchObject({ ok: false, kind: "unauthorized" });
  });

  it("returns what's left of the rate-limit budget", async () => {
    const body = {
      data: {
        rateLimit: { limit: 5000, remaining: 4990, resetAt: "2026-12-01T10:00:00Z" },
        search: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
      },
    };
    const result = await fetchInbox(
      "t",
      { login: "octo", teams: [] },
      async () => new Response(JSON.stringify(body)),
    );
    expect(result).toEqual({
      ok: true,
      items: [],
      blocked: new Map(),
      budget: { limit: 5000, remaining: 4990, resetAt: Date.parse("2026-12-01T10:00:00Z") },
    });
  });
});

const requested = (day: string, login: string) => ({
  typename: "ReviewRequestedEvent",
  createdAt: `2026-11-${day}T00:00:00Z`,
  requestedReviewer: { typename: "User", login },
});
const timeline = (nodes: unknown[], startCursor: string | null) => ({
  pageInfo: { hasPreviousPage: startCursor !== null, startCursor },
  nodes,
});
// The newest 20 events only name someone else; the viewer's request is further back.
const long = pr(3, "20", {
  id: "PR_3",
  timelineItems: timeline([requested("20", "other")], "t1"),
});
const earlier = (nodes: unknown[], startCursor: string | null) =>
  new Response(JSON.stringify({ data: { node: { timelineItems: timeline(nodes, startCursor) } } }));

const more = () => earlier([requested("01", "someone")], "more");

const run = async (answers: Response[]) => {
  const asked: unknown[] = [];
  const fetchFn: typeof fetch = async (_url, init) => {
    asked.push(JSON.parse(String(init?.body)).variables);
    return answers.shift() ?? new Response("{}", { status: 502 });
  };
  const result = await fetchInbox("t", { login: "octo", teams: [] }, fetchFn);
  return { item: result.ok ? result.items[0] : null, asked };
};

describe("fetchInbox with a long timeline", () => {
  it("fetches earlier events until the viewer's request turns up", async () => {
    const { item, asked } = await run([
      page([long], null),
      earlier([requested("02", "someone")], "t2"),
      earlier([requested("04", "octo")], null),
    ]);
    expect(item).toMatchObject({
      requestedAt: "2026-11-04T00:00:00Z",
      requestedAtApproximate: false,
    });
    expect(asked.slice(1)).toEqual([
      { id: "PR_3", before: "t1" },
      { id: "PR_3", before: "t2" },
    ]);
  });

  it("keeps the approximate time when earlier events can't be read", async () => {
    const { item, asked } = await run([page([long], null)]);
    expect(item).toMatchObject({ requestedAtApproximate: true });
    expect(asked).toHaveLength(2);
  });

  it("stops after a few pages", async () => {
    const { item, asked } = await run([page([long], null), more(), more(), more(), more()]);
    expect(item).toMatchObject({ requestedAtApproximate: true });
    expect(asked).toHaveLength(4);
  });
});

describe("fetchInbox blocked orgs", () => {
  it("names orgs the search couldn't show", async () => {
    const result = await fetchInbox("t", { login: "octo", teams: [] }, async () =>
      page([pr(1, "09"), null], null, [
        { message: restricted("secret-co"), path: ["search", "nodes", 1] },
        { message: SAML, path: ["search", "nodes", 2] },
      ]),
    );
    expect(result.ok && [...result.blocked]).toEqual([["secret-co", "needs-approval"]]);
  });
});

const answer = (body: unknown) => async () => new Response(JSON.stringify(body));
const teamsAt = (index: number) => ["viewer", "organizations", "nodes", index, "teams"];

describe("fetchViewerOrgs", () => {
  it("lists the viewer's orgs and teams as org/slug", async () => {
    const body = {
      data: {
        viewer: {
          organizations: {
            nodes: [{ login: "acme", teams: { nodes: [{ slug: "web" }, null] } }, null],
          },
        },
      },
    };
    expect(await fetchViewerOrgs("t", "octo", answer(body))).toEqual({
      ok: true,
      data: { teams: ["acme/web"], orgs: [{ login: "acme", access: "ok" }] },
    });
  });

  it("marks orgs that withhold their teams, by path or by name", async () => {
    const body = {
      data: {
        viewer: {
          organizations: {
            nodes: [
              { login: "acme", teams: { nodes: [{ slug: "web" }] } },
              { login: "sso-co", teams: null },
              { login: "locked", teams: null },
              null,
            ],
          },
        },
      },
      errors: [
        { message: SAML, path: teamsAt(1), extensions: { saml_failure: true } },
        { message: restricted("locked"), path: teamsAt(2) },
        { message: restricted("hidden-co"), path: ["viewer", "organizations", "nodes", 3] },
        { message: "Something else", path: teamsAt(0) },
      ],
    };
    expect(await fetchViewerOrgs("t", "octo", answer(body))).toEqual({
      ok: true,
      data: {
        teams: ["acme/web"],
        orgs: [
          { login: "acme", access: "ok" },
          { login: "sso-co", access: "needs-sso" },
          { login: "locked", access: "needs-approval" },
          { login: "hidden-co", access: "needs-approval" },
        ],
      },
    });
  });

  it("goes on with no orgs when GitHub withholds the list", async () => {
    const body = { data: { viewer: { organizations: null } }, errors: [{ message: "x" }] };
    expect(await fetchViewerOrgs("t", "octo", answer(body))).toEqual({
      ok: true,
      data: { teams: [], orgs: [] },
    });
  });

  it("passes failures through", async () => {
    const result = await fetchViewerOrgs(
      "t",
      "octo",
      async () => new Response("{}", { status: 502 }),
    );
    expect(result).toMatchObject({ ok: false, kind: "failed" });
  });
});
