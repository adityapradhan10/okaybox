// Comparing and merging orgs by login, which GitHub treats case-insensitively.
import type { Blocked, OrgAccessEntry } from "@okaybox/source-control-github";

export const sameOrg = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The viewer's orgs, then any org the search named that isn't one of them. */
export const mergeOrgs = (
  orgs: OrgAccessEntry[],
  fromSearch: Map<string, Blocked>,
): OrgAccessEntry[] => [
  ...orgs,
  ...[...fromSearch]
    .filter(([login]) => !orgs.some((org) => sameOrg(org.login, login)))
    .map(([login, access]) => ({ login, access })),
];
