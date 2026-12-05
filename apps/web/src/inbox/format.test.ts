import type { Inbox, InboxProblem } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import {
  inboxStatus,
  isLongWait,
  requestCount,
  reviewState,
  staleNotice,
  updatedAgo,
  waited,
} from "./format.ts";
import { testItem } from "./testItem.ts";

const now = Date.parse("2026-12-01T12:00:00Z");
const ago = (ms: number) => new Date(now - ms).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const loadedInbox: Inbox = {
  items: [],
  orgs: [],
  refreshedAt: now - 3 * MIN,
  refreshing: false,
  problem: null,
  layout: { showOwn: true, collapsed: [], only: null },
};

describe("waited", () => {
  it.each([
    [0, "1m"],
    [30 * MIN, "30m"],
    [5 * HOUR, "5h"],
    [3 * DAY, "3d"],
    [13 * DAY, "13d"],
    [21 * DAY, "3w"],
    [-5 * MIN, "1m"],
  ])("writes %i ms as %s", (ms, text) => {
    expect(waited(ago(ms), now)).toBe(text);
  });
});

describe("isLongWait", () => {
  it("marks a review request at two days, never the viewer's own PR", () => {
    expect(isLongWait({ ...testItem, requestedAt: ago(2 * DAY - MIN) }, now)).toBe(false);
    expect(isLongWait({ ...testItem, requestedAt: ago(2 * DAY) }, now)).toBe(true);
    expect(isLongWait({ ...testItem, own: true, requestedAt: ago(9 * DAY) }, now)).toBe(false);
  });
});

describe("reviewState", () => {
  it.each([
    [{ isDraft: true, reviewDecision: "approved" as const }, "Draft"],
    [{ reviewDecision: "approved" as const }, "Approved"],
    [{ reviewDecision: "changes_requested" as const }, "Changes requested"],
    [{ reviewDecision: "review_required" as const, reviewers: ["ana"] }, "Waiting for reviewers"],
    [{ reviewers: ["ana"] }, "Waiting for reviewers"],
    [{ reviewDecision: "review_required" as const }, "Review required"],
    [{}, "No reviewers requested"],
  ])("for %o says %s", (change, expected) => {
    expect(reviewState({ ...testItem, own: true, ...change })).toBe(expected);
  });
});

describe("requestCount", () => {
  it("counts only the PRs requesting the viewer's review", () => {
    const items = [testItem, { ...testItem, own: true }, testItem];
    expect(requestCount({ ...loadedInbox, items })).toBe(2);
    expect(requestCount(null)).toBe(0);
  });
});

describe("updatedAgo", () => {
  it.each([
    [10_000, "just now"],
    [3 * MIN, "3 min ago"],
    [2 * HOUR, "2 h ago"],
  ])("writes %i ms as %s", (ms, text) => {
    expect(updatedAgo(now - ms, now)).toBe(text);
  });
});

describe("inboxStatus", () => {
  const loaded = loadedInbox;
  it.each([
    [null, false, { count: "", updated: "" }],
    [null, true, { count: "", updated: "Loading…" }],
    [{ ...loaded, refreshedAt: null }, true, { count: "", updated: "Loading…" }],
    [loaded, false, { count: "0", updated: "Updated 3 min ago" }],
    [loaded, true, { count: "0", updated: "Refreshing…" }],
  ])("for %o, refreshing %s", (inbox, refreshing, expected) => {
    expect(inboxStatus(inbox, refreshing, now)).toEqual(expected);
  });
});

describe("staleNotice", () => {
  const inbox = loadedInbox;
  const problem = (kind: InboxProblem["kind"], retryAt: number | null = null) => ({
    ...inbox,
    problem: { kind, message: "GitHub answered 502.", retryAt },
  });

  it("says nothing when the last refresh worked", () => {
    expect(staleNotice(inbox, now)).toBeNull();
    expect(staleNotice(null, now)).toBeNull();
  });

  it("says when the list is from", () => {
    expect(staleNotice(problem("offline"), now)).toBe(
      "You're offline. Showing the list from 3 min ago.",
    );
    expect(staleNotice({ ...problem("offline"), refreshedAt: null }, now)).toBe("You're offline.");
  });

  it("says when okaybox tries again, or that it stopped", () => {
    expect(staleNotice(problem("rate_limited", now + 5 * MIN), now)).toMatch(
      /^GitHub's rate limit was reached\. Showing the list from 3 min ago\. Trying again at .+\.$/,
    );
    expect(staleNotice(problem("failed"), now)).toBe(
      "GitHub answered 502. Showing the list from 3 min ago. Refresh to try again.",
    );
  });
});
