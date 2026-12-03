// Orgs okaybox can't read, from the partial errors GitHub returns beside the
// data, and the GitHub page that fixes each. See docs/internals/04_github.md#organization-approval.
import type { AuthSource, OrgAccess } from "@okaybox/contracts";

import { OAUTH_CLIENT_ID } from "./deviceFlow.ts";
import type { GraphqlError } from "./graphql.ts";

export type Blocked = Exclude<OrgAccess, "ok">;

export interface OrgAccessEntry {
  login: string;
  access: OrgAccess;
}

/** GitHub CLI's public OAuth client ID: a `gh` login's token belongs to that app. */
const GH_CLI_CLIENT_ID = "178c6fc778ccc68e1d6a";

/** Why GitHub withheld something, when the reason is an org's policy. */
export function blockedBy(error: GraphqlError): Blocked | null {
  if (error.samlFailure || /SAML enforcement/i.test(error.message)) return "needs-sso";
  if (/OAuth App access restrictions/i.test(error.message)) return "needs-approval";
  return null;
}

/** The org an OAuth-restriction message names: "the `acme` organization has enabled ...". */
export const namedOrg = (message: string): string | null =>
  /`([^`]+)` organization/.exec(message)?.[1] ?? null;

/** Blocked orgs by login, for errors `loginOf` can tie to an org. The first reason wins. */
export function blockedOrgs(
  errors: GraphqlError[] | undefined,
  loginOf: (error: GraphqlError) => string | null,
): Map<string, Blocked> {
  const blocked = new Map<string, Blocked>();
  for (const error of errors ?? []) {
    const access = blockedBy(error);
    const login = access ? loginOf(error) : null;
    if (access && login && !blocked.has(login)) blocked.set(login, access);
  }
  return blocked;
}

/**
 * The page that fixes an org's access. Approval is requested from the authorized app's page,
 * which lists each org with a Request button; SSO starts at the org's SSO page.
 */
export function orgFixUrl(
  login: string,
  access: OrgAccess,
  source: AuthSource,
): string | undefined {
  if (access === "needs-sso") return `https://github.com/orgs/${encodeURIComponent(login)}/sso`;
  if (access === "needs-approval") {
    const clientId = source === "gh-cli" ? GH_CLI_CLIENT_ID : OAUTH_CLIENT_ID;
    return `https://github.com/settings/connections/applications/${clientId}`;
  }
  return undefined;
}
