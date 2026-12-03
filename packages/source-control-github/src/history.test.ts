import { describe, expect, it } from "vitest";

import {
  fetchTimeline,
  firstLine,
  toTimeline,
  type EventNode,
  type HistoryNode,
} from "./history.ts";

const at = (minute: number) => `2026-12-01T10:${String(minute).padStart(2, "0")}:00Z`;
const octo = { login: "octo", avatarUrl: "https://avatars.githubusercontent.com/u/1" };

const history = (nodes: Array<EventNode | null>, totalCount = nodes.length): HistoryNode => ({
  createdAt: at(0),
  author: { login: "dev" },
  timelineItems: { totalCount, nodes },
});

const commit = (oid: string, minute: number, login: string | null = "dev"): EventNode => ({
  typename: "PullRequestCommit",
  commit: {
    oid,
    messageHeadline: `Commit ${oid}`,
    committedDate: at(minute),
    author: { name: "Dev Name", avatarUrl: null, user: login ? { login } : null },
  },
});

describe("toTimeline", () => {
  it("starts with when the PR was opened, and groups commits next to each other as one push", () => {
    const { items, earlier } = toTimeline(
      history([
        commit("a1", 1),
        commit("a2", 2),
        {
          typename: "ReviewRequestedEvent",
          createdAt: at(3),
          actor: octo,
          requestedReviewer: { typename: "User", login: "li" },
        },
        commit("b1", 4, null),
        null,
      ]),
    );
    expect(earlier).toBe(0);
    expect(items).toEqual([
      { kind: "opened", at: at(0), actor: { login: "dev", avatarUrl: "" } },
      {
        kind: "commits",
        at: at(1),
        actor: { login: "dev", avatarUrl: "" },
        commits: [
          { sha: "a1", headline: "Commit a1" },
          { sha: "a2", headline: "Commit a2" },
        ],
      },
      { kind: "review_requested", at: at(3), actor: octo, reviewer: "li" },
      {
        kind: "commits",
        at: at(4),
        actor: { login: "Dev Name", avatarUrl: "" },
        commits: [{ sha: "b1", headline: "Commit b1" }],
      },
    ]);
  });

  it("maps every kind of event it shows", () => {
    const team = { typename: "Team", slug: "web", organization: { login: "acme" } };
    const label = { name: "size:L", color: "d73a4a" };
    const { items } = toTimeline(
      history([
        {
          typename: "HeadRefForcePushedEvent",
          createdAt: at(1),
          actor: octo,
          beforeCommit: { oid: "b" },
          afterCommit: null,
        },
        {
          typename: "ReviewRequestRemovedEvent",
          createdAt: at(2),
          actor: octo,
          requestedReviewer: team,
        },
        {
          typename: "PullRequestReview",
          submittedAt: at(3),
          author: octo,
          state: "APPROVED",
          body: "LGTM\n\nmore",
          url: "r1",
        },
        {
          typename: "PullRequestReview",
          submittedAt: null,
          author: octo,
          state: "PENDING",
          body: "",
          url: "r2",
        },
        {
          typename: "IssueComment",
          createdAt: at(4),
          author: octo,
          body: "**Nice** [docs](https://x)",
          url: "c1",
        },
        { typename: "LabeledEvent", createdAt: at(5), actor: octo, label },
        { typename: "UnlabeledEvent", createdAt: at(6), actor: null, label },
        { typename: "UnlabeledEvent", createdAt: at(6), actor: octo, label: null },
        {
          typename: "RenamedTitleEvent",
          createdAt: at(7),
          actor: octo,
          previousTitle: "Old",
          currentTitle: "New",
        },
        {
          typename: "BaseRefChangedEvent",
          createdAt: at(8),
          actor: octo,
          previousRefName: "dev",
          currentRefName: "main",
        },
        { typename: "ConvertToDraftEvent", createdAt: at(9), actor: octo },
        { typename: "ReadyForReviewEvent", createdAt: at(10), actor: octo },
        { typename: "ClosedEvent", createdAt: at(11), actor: octo },
        { typename: "ReopenedEvent", createdAt: at(12), actor: octo },
        {
          typename: "MergedEvent",
          createdAt: at(13),
          actor: octo,
          commit: { oid: "m1" },
          mergeRefName: "main",
        },
        { typename: "SomethingNew", createdAt: at(14), actor: octo },
      ]),
    );
    expect(
      items.slice(1).map((item) => ({ ...item, at: undefined, actor: item.actor.login })),
    ).toEqual([
      { kind: "force_pushed", before: "b", after: null, at: undefined, actor: "octo" },
      { kind: "review_request_removed", reviewer: "acme/web", at: undefined, actor: "octo" },
      {
        kind: "reviewed",
        state: "approved",
        text: "LGTM",
        url: "r1",
        at: undefined,
        actor: "octo",
      },
      { kind: "commented", text: "Nice docs", url: "c1", at: undefined, actor: "octo" },
      { kind: "labeled", label, at: undefined, actor: "octo" },
      { kind: "unlabeled", label, at: undefined, actor: "ghost" },
      { kind: "renamed", from: "Old", to: "New", at: undefined, actor: "octo" },
      { kind: "base_changed", from: "dev", to: "main", at: undefined, actor: "octo" },
      { kind: "converted_to_draft", at: undefined, actor: "octo" },
      { kind: "ready_for_review", at: undefined, actor: "octo" },
      { kind: "closed", at: undefined, actor: "octo" },
      { kind: "reopened", at: undefined, actor: "octo" },
      { kind: "merged", sha: "m1", into: "main", at: undefined, actor: "octo" },
    ]);
  });

  it("says how many older events GitHub has", () => {
    expect(toTimeline(history([commit("a", 1)], 250)).earlier).toBe(249);
  });
});

describe("firstLine", () => {
  it.each([
    ["Plain words", "Plain words"],
    ["<!-- template -->\r\n\r\n## Summary\r\nMore", "Summary"],
    ["> quoted **bold** `code`", "quoted bold code"],
    ["![shot](https://x/y.png)\n- item <b>one</b>", "item one"],
    ["---\nAfter a rule", "After a rule"],
    ["", ""],
  ])("%j reads %j", (body, line) => {
    expect(firstLine(body)).toBe(line);
  });

  it("cuts a long line", () => {
    expect(firstLine("x".repeat(300))).toHaveLength(200);
  });
});

const answer = (data: unknown) => async () => new Response(JSON.stringify({ data }));

describe("fetchTimeline", () => {
  const ref = { owner: "acme", repo: "web", number: 7 };

  it("asks for the newest 100 events and maps them", async () => {
    let sent = "";
    const result = await fetchTimeline("tok", ref, async (_url, init) => {
      sent = String(init?.body);
      return answer({ repository: { pullRequest: history([]) } })();
    });
    expect(sent).toContain("timelineItems(last: 100");
    expect(result).toMatchObject({ ok: true, data: { items: [{ kind: "opened" }], earlier: 0 } });
  });

  it("says when the PR isn't there", async () => {
    const result = await fetchTimeline("tok", ref, answer({ repository: { pullRequest: null } }));
    expect(result).toMatchObject({ ok: false, kind: "failed" });
  });

  it("passes on a failed call", async () => {
    const result = await fetchTimeline("tok", ref, async () => new Response("", { status: 502 }));
    expect(result).toMatchObject({ ok: false, message: "GitHub answered 502." });
  });
});
