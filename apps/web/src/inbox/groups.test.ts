import type { Inbox, InboxItem, InboxLayout } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { applyFilter } from "./filter.ts";
import { testItem } from "./testItem.ts";
import { allGroups, navigable, shownGroups, toggled } from "./groups.ts";

const base = testItem;

const item = (repo: string, number: number): InboxItem => ({
  ...base,
  ref: { owner: "acme", repo, number },
});

// Oldest first, as main sends them: web's oldest leads, so web's folder comes first.
const items = [item("web", 1), item("api", 2), item("web", 3), item("api", 4)];

const inbox = (layout: Partial<InboxLayout> = {}): Inbox => ({
  items,
  orgs: [],
  refreshedAt: 1,
  refreshing: false,
  problem: null,
  layout: { showOwn: true, collapsed: [], only: null, ...layout },
});

const numbers = (list: InboxItem[]) => list.map((i) => i.ref.number);

describe("allGroups", () => {
  it("puts each repository's PRs in a folder, in the order of its longest-waiting PR", () => {
    const groups = allGroups(inbox({ collapsed: ["acme/api"] }));
    expect(groups.map((g) => [g.repo, numbers(g.items), g.collapsed])).toEqual([
      ["acme/web", [1, 3], false],
      ["acme/api", [2, 4], true],
    ]);
    expect(allGroups(null)).toEqual([]);
  });
});

describe("shownGroups", () => {
  it("shows only the chosen repository, or every one", () => {
    expect(shownGroups(inbox({ only: "acme/api" })).map((g) => g.repo)).toEqual(["acme/api"]);
    expect(shownGroups(inbox({ only: "acme/gone" }))).toEqual([]);
    expect(shownGroups(inbox()).map((g) => g.repo)).toEqual(["acme/web", "acme/api"]);
  });
});

describe("navigable", () => {
  it("skips collapsed folders and repositories not shown", () => {
    expect(numbers(navigable(inbox(), null))).toEqual([1, 3, 2, 4]);
    expect(numbers(navigable(inbox({ collapsed: ["acme/web"] }), null))).toEqual([2, 4]);
    expect(numbers(navigable(inbox({ only: "acme/web" }), null))).toEqual([1, 3]);
  });

  it("keeps the open PR in its place when its folder is collapsed", () => {
    const open = { owner: "acme", repo: "web", number: 3 };
    expect(numbers(navigable(inbox({ collapsed: ["acme/web"] }), open))).toEqual([3, 2, 4]);
  });
});

describe("toggled", () => {
  it("collapses a folder, and expands it again", () => {
    expect(toggled(["a/b"], "c/d")).toEqual(["a/b", "c/d"]);
    expect(toggled(["a/b", "c/d"], "a/b")).toEqual(["c/d"]);
  });
});

describe("filtering", () => {
  it("leaves out the PRs the filter doesn't keep, and folders left empty", () => {
    const filter = { author: null, reviewer: null, assignee: "bo" };
    const assigned = { ...item("api", 5), assignees: ["bo"] };
    const filtered = applyFilter({ ...inbox(), items: [...items, assigned] }, filter);
    expect(shownGroups(filtered).map((g) => [g.repo, numbers(g.items)])).toEqual([
      ["acme/api", [5]],
    ]);
    expect(numbers(navigable(filtered, null))).toEqual([5]);
    expect(applyFilter(null, filter)).toBeNull();
  });
});
