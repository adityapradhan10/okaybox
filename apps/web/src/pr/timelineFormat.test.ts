import type { ReviewThread, TimelineItem } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import {
  threadLocation,
  timelineLine,
  timelineQuote,
  timelineRows,
  timelineUrl,
} from "./timelineFormat.ts";

const base = { at: "2026-12-01T00:00:00Z", actor: { login: "octo", avatarUrl: "" } };
const label = { name: "bug", color: "d73a4a" };

describe("timelineLine", () => {
  it.each<[TimelineItem, string, string]>([
    [{ ...base, kind: "opened" }, "pullRequest", "opened this pull request"],
    [
      { ...base, kind: "commits", commits: [{ sha: "a", headline: "A" }] },
      "commit",
      "pushed 1 commit",
    ],
    [
      {
        ...base,
        kind: "commits",
        commits: [
          { sha: "a", headline: "A" },
          { sha: "b", headline: "B" },
        ],
      },
      "commit",
      "pushed 2 commits",
    ],
    [
      { ...base, kind: "force_pushed", before: "aaaaaaaaa", after: "bbbbbbbbb" },
      "forcePush",
      "force-pushed from aaaaaaa to bbbbbbb",
    ],
    [{ ...base, kind: "force_pushed", before: null, after: "b" }, "forcePush", "force-pushed"],
    [
      { ...base, kind: "review_requested", reviewer: "acme/web" },
      "userPlus",
      "asked acme/web for a review",
    ],
    [
      { ...base, kind: "review_request_removed", reviewer: "li" },
      "userMinus",
      "removed the review request for li",
    ],
    [
      { ...base, kind: "reviewed", state: "approved", text: "", url: "" },
      "checkCircle",
      "approved",
    ],
    [
      { ...base, kind: "reviewed", state: "changes_requested", text: "", url: "" },
      "circleX",
      "requested changes",
    ],
    [{ ...base, kind: "reviewed", state: "commented", text: "", url: "" }, "message", "reviewed"],
    [
      { ...base, kind: "reviewed", state: "dismissed", text: "", url: "" },
      "circleSlash",
      "reviewed, since dismissed",
    ],
    [{ ...base, kind: "commented", text: "Hi", url: "u" }, "message", "commented"],
    [{ ...base, kind: "labeled", label }, "tag", "added"],
    [{ ...base, kind: "unlabeled", label }, "tag", "removed"],
    [
      { ...base, kind: "renamed", from: "A", to: "B" },
      "pencil",
      "changed the title from “A” to “B”",
    ],
    [
      { ...base, kind: "base_changed", from: "dev", to: "main" },
      "branch",
      "changed the base branch from dev to main",
    ],
    [{ ...base, kind: "ready_for_review" }, "eye", "marked this ready for review"],
    [{ ...base, kind: "converted_to_draft" }, "pullRequestDraft", "converted this to a draft"],
    [
      { ...base, kind: "merged", sha: "cccccccccc", into: "main" },
      "merge",
      "merged ccccccc into main",
    ],
    [{ ...base, kind: "merged", sha: "", into: "main" }, "merge", "merged this into main"],
    [{ ...base, kind: "closed" }, "pullRequestClosed", "closed this"],
    [{ ...base, kind: "reopened" }, "pullRequest", "reopened this"],
  ])("%#: %s", (item, icon, did) => {
    expect(timelineLine(item)).toMatchObject({ icon, did });
  });
});

describe("timelineQuote and timelineUrl", () => {
  it("quote and link reviews and comments only", () => {
    const comment: TimelineItem = { ...base, kind: "commented", text: "First line", url: "u1" };
    expect(timelineQuote(comment)).toBe("First line");
    expect(timelineUrl(comment)).toBe("u1");
    const opened: TimelineItem = { ...base, kind: "opened" };
    expect(timelineQuote(opened)).toBe("");
    expect(timelineUrl(opened)).toBeNull();
    expect(timelineUrl({ ...comment, url: "" })).toBeNull();
  });
});

const thread = (createdAt: string, line: number | null = 3): ReviewThread => ({
  author: "octo",
  path: "src/a.ts",
  line,
  side: "RIGHT",
  resolved: false,
  outdated: false,
  body: "Hm",
  createdAt,
  replies: 0,
  firstReplies: [],
  url: `https://github.com/o/r/pull/1#${createdAt}`,
});

describe("timelineRows", () => {
  it("puts threads among the events by time, without the opened event", () => {
    const opened: TimelineItem = { ...base, kind: "opened" };
    const review: TimelineItem = {
      ...base,
      at: "2026-12-02T00:00:00Z",
      kind: "reviewed",
      state: "commented",
      text: "",
      url: "u",
    };
    const later: TimelineItem = { ...base, at: "2026-12-04T00:00:00Z", kind: "closed" };
    const rows = timelineRows(
      [opened, review, later],
      [thread("2026-12-03T00:00:00Z"), thread("2026-12-02T00:00:00Z")],
    );
    expect(rows.map((row) => `${row.kind} ${row.at.slice(8, 10)}`)).toEqual([
      "event 02",
      "thread 02",
      "thread 03",
      "event 04",
    ]);
  });
});

describe("threadLocation", () => {
  it("gives the path and line, or the path alone", () => {
    expect(threadLocation(thread("x"))).toBe("src/a.ts:3");
    expect(threadLocation(thread("x", null))).toBe("src/a.ts");
  });
});
