import { describe, expect, it } from "vitest";

import { OAUTH_CLIENT_ID } from "./deviceFlow.ts";
import { blockedBy, blockedOrgs, orgFixUrl } from "./orgs.ts";

const error = (message: string, samlFailure = false) => ({ message, path: [], samlFailure });

describe("blockedBy", () => {
  it.each([
    [error("anything", true), "needs-sso"],
    [error("Resource protected by organization SAML enforcement."), "needs-sso"],
    [error("the `a` organization has enabled OAuth App access restrictions"), "needs-approval"],
    [error("Could not resolve to a node"), null],
  ])("classifies %o", (input, access) => {
    expect(blockedBy(input)).toBe(access);
  });
});

describe("blockedOrgs", () => {
  it("keeps the first reason per org and skips errors without an org", () => {
    const errors = [error("x", true), error("y", true), error("OAuth App access restrictions")];
    const logins = ["acme", null, "acme"];
    expect([...blockedOrgs(errors, () => logins.shift() ?? null)]).toEqual([["acme", "needs-sso"]]);
    expect(blockedOrgs(undefined, () => "acme").size).toBe(0);
  });
});

describe("orgFixUrl", () => {
  it("links SSO to the org's SSO page", () => {
    expect(orgFixUrl("a b", "needs-sso", "gh-cli")).toBe("https://github.com/orgs/a%20b/sso");
  });

  it("links approval to the app the token belongs to", () => {
    expect(orgFixUrl("acme", "needs-approval", "device-flow")).toBe(
      `https://github.com/settings/connections/applications/${OAUTH_CLIENT_ID}`,
    );
    expect(orgFixUrl("acme", "needs-approval", "gh-cli")).toBe(
      "https://github.com/settings/connections/applications/178c6fc778ccc68e1d6a",
    );
  });

  it("has nothing to fix for a readable org", () => {
    expect(orgFixUrl("acme", "ok", "gh-cli")).toBeUndefined();
  });
});
