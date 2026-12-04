import type { InboxItem } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { DEFAULT_LAYOUT } from "../settings/settingsFile.ts";
import { choicesIn, listed, NO_CHOICES, withOrg } from "./choices.ts";

const base: InboxItem = {
  ref: { owner: "acme", repo: "web", number: 1 },
  title: "t",
  author: "dev",
  authorIsBot: false,
  url: "u",
  isDraft: false,
  headSha: "s",
  additions: 0,
  deletions: 0,
  changedFiles: 0,
  checks: "none",
  own: false,
  requestedAt: "2026-11-01T00:00:00Z",
  requestedAtApproximate: false,
  updatedAt: "2026-11-02T00:00:00Z",
  reviewDecision: null,
  reviewers: [],
  assignees: [],
};

const item = (owner: string, own: boolean): InboxItem => ({
  ...base,
  ref: { ...base.ref, owner },
  own,
});

describe("listed", () => {
  const mine = item("acme", true);
  const theirs = item("acme", false);
  const other = item("Other", false);

  it("lists everything by default", () => {
    expect(listed(NO_CHOICES, [mine, theirs, other])).toEqual([mine, theirs, other]);
  });

  it("leaves out hidden orgs, whatever the case, and the viewer's own PRs when asked", () => {
    const choices = { hiddenOrgs: ["other"], layout: { ...DEFAULT_LAYOUT, showOwn: false } };
    expect(listed(choices, [mine, theirs, other])).toEqual([theirs]);
  });
});

describe("withOrg", () => {
  it("hides an org once, and shows it again whatever the case", () => {
    expect(withOrg(["a"], "b", true)).toEqual(["a", "b"]);
    expect(withOrg(["a", "B"], "b", true)).toEqual(["a", "b"]);
    expect(withOrg(["a", "B"], "b", false)).toEqual(["a"]);
  });
});

describe("choicesIn", () => {
  it("reads the hidden orgs and the layout from the settings", () => {
    const inbox = { showOwn: false, collapsed: [], only: null };
    expect(
      choicesIn({ hiddenOrgs: ["a"], keys: {}, reviewersOff: [], inbox, theme: "system" }),
    ).toEqual({
      hiddenOrgs: ["a"],
      layout: inbox,
    });
  });
});
