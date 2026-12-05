// How Settings and the inbox describe orgs okaybox can't read. Pure, so it's tested.
import type { AuthSource, Inbox, OrgStatus } from "@okaybox/contracts";

/** Orgs okaybox can't read that the viewer hasn't hidden: the ones the inbox warns about. */
export const unreadableOrgs = (inbox: Inbox | null): OrgStatus[] =>
  (inbox?.orgs ?? []).filter((org) => org.access !== "ok" && !org.hidden);

/** "acme", "acme and globex", "acme, globex and initech". */
export const listOrgs = (orgs: OrgStatus[]): string =>
  new Intl.ListFormat("en", { type: "conjunction" }).format(orgs.map((org) => org.login));

interface OrgCopy {
  status: string;
  /** The fix link's label, when there is something to fix. */
  fix?: string;
  /** What to do after following the link. */
  next?: string;
}

/** What Settings → GitHub says about an org, for how the viewer signed in. */
export function describeOrg(org: OrgStatus, source: AuthSource): OrgCopy {
  if (org.access === "needs-approval") {
    return {
      status: "Restricts third-party apps",
      fix: "Request approval",
      next: "An org owner approves the request, then check again.",
    };
  }
  if (org.access === "needs-sso") {
    return {
      status: "Needs SSO authorization",
      fix: "Authorize SSO",
      next:
        source === "gh-cli"
          ? "Then run gh auth refresh in your terminal and check again."
          : "Then sign out and sign in again.",
    };
  }
  return { status: "Readable" };
}

/** The line under an org's name in Settings → GitHub. */
export function orgDetail(org: OrgStatus, source: AuthSource): string {
  const { status, next } = describeOrg(org, source);
  if (org.hidden) return `Hidden · ${status}`;
  return next ? `${status}. ${next}` : status;
}
