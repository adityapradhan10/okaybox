import type { Inbox, OrgStatus } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { describeOrg, listOrgs, orgDetail, unreadableOrgs } from "./orgs.ts";

const org = (login: string, access: OrgStatus["access"], hidden = false): OrgStatus => ({
  login,
  access,
  hidden,
});

describe("unreadableOrgs", () => {
  it("keeps orgs okaybox can't read that aren't hidden", () => {
    const inbox: Inbox = {
      items: [],
      refreshedAt: 1,
      refreshing: false,
      problem: null,
      layout: { showOwn: true, collapsed: [], only: null },
      orgs: [org("a", "ok"), org("b", "needs-sso"), org("c", "needs-approval", true)],
    };
    expect(unreadableOrgs(inbox).map((o) => o.login)).toEqual(["b"]);
    expect(unreadableOrgs(null)).toEqual([]);
  });
});

describe("listOrgs", () => {
  it("joins logins in a sentence", () => {
    expect(listOrgs([org("a", "ok")])).toBe("a");
    expect(listOrgs([org("a", "ok"), org("b", "ok"), org("c", "ok")])).toBe("a, b, and c");
  });
});

describe("describeOrg", () => {
  it("says how to get approval", () => {
    expect(describeOrg(org("a", "needs-approval"), "gh-cli")).toMatchObject({
      fix: "Request approval",
    });
  });

  it("says how to finish SSO for each sign-in", () => {
    expect(describeOrg(org("a", "needs-sso"), "gh-cli").next).toContain("gh auth refresh");
    expect(describeOrg(org("a", "needs-sso"), "device-flow").next).toContain("sign in again");
  });

  it("has nothing to fix for a readable org", () => {
    expect(describeOrg(org("a", "ok"), "gh-cli")).toEqual({ status: "Readable" });
  });
});

describe("orgDetail", () => {
  it("says what to do, unless the org is hidden", () => {
    expect(orgDetail(org("a", "ok"), "gh-cli")).toBe("Readable");
    expect(orgDetail(org("a", "needs-approval"), "gh-cli")).toBe(
      "Restricts third-party apps. An org owner approves the request, then check again.",
    );
    expect(orgDetail(org("a", "needs-sso", true), "gh-cli")).toBe(
      "Hidden · Needs SSO authorization",
    );
  });
});
