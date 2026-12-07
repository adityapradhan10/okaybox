import type { InboxItem } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { neighbour } from "./neighbour.ts";

const inboxItem: InboxItem = {
  ref: { owner: "a", repo: "r", number: 1 },
  title: "From inbox",
  author: "dev",
  authorIsBot: false,
  url: "u",
  isDraft: true,
  headSha: "h0",
  additions: 1,
  deletions: 1,
  changedFiles: 1,
  checks: "none",
  requestedAt: "2026-12-01T00:00:00Z",
  own: false,
  requestedAtApproximate: false,
  updatedAt: "2026-11-02T00:00:00Z",
  reviewDecision: null,
  reviewers: [],
  assignees: [],
};
const item = (number: number): InboxItem => ({
  ...inboxItem,
  ref: { owner: "a", repo: "r", number },
});
const items = [item(1), item(2), item(3)];
const LAYOUT = { showOwn: true, collapsed: [], only: null };
const inbox = { items, orgs: [], refreshedAt: 1, refreshing: false, problem: null, layout: LAYOUT };

describe("neighbour", () => {
  it("steps through the inbox and stops at either end", () => {
    expect(neighbour(inbox, item(2).ref, 1)).toBe(items[2]);
    expect(neighbour(inbox, item(2).ref, -1)).toBe(items[0]);
    expect(neighbour(inbox, item(3).ref, 1)).toBeNull();
    expect(neighbour(inbox, item(1).ref, -1)).toBeNull();
  });

  it("starts at the first or last PR when none is open, or the open one left the inbox", () => {
    expect(neighbour(inbox, null, 1)).toBe(items[0]);
    expect(neighbour(inbox, null, -1)).toBe(items[2]);
    expect(neighbour(inbox, item(9).ref, 1)).toBe(items[0]);
    expect(neighbour(null, null, 1)).toBeNull();
  });
});
