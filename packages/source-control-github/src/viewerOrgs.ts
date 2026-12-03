// The viewer's orgs, whether okaybox can read each, and the viewer's teams.
import { graphql, type GraphqlError, type GraphqlResult } from "./graphql.ts";
import { blockedOrgs, namedOrg, type OrgAccessEntry } from "./orgs.ts";

const ORGS_QUERY = `query Orgs($login: String!) {
  viewer { organizations(first: 100) { nodes { login teams(first: 100, userLogins: [$login]) { nodes { slug } } } } }
}`;

interface OrgNode {
  login: string;
  /** Null when the org withholds its teams, which says okaybox can't read it. */
  teams: { nodes: Array<{ slug: string } | null> } | null;
}

interface OrgsData {
  /** Null pieces when GitHub withholds the whole list behind a partial error. */
  viewer: { organizations: { nodes: Array<OrgNode | null> | null } | null } | null;
}

export interface ViewerOrgs {
  /** `org/slug` for each team the viewer is on, in orgs okaybox can read. */
  teams: string[];
  /** Every org the viewer belongs to, and whether okaybox can read it. */
  orgs: OrgAccessEntry[];
}

/** Which node of `viewer.organizations` an error sits under. */
const orgIndex = (path: GraphqlError["path"]): number | null =>
  path[0] === "viewer" && path[1] === "organizations" && typeof path[3] === "number"
    ? path[3]
    : null;

/**
 * The viewer's orgs, whether okaybox can read each, and their teams as `org/slug`. An org that
 * restricts OAuth apps or enforces SSO withholds its teams with a partial error. Costs 1 point.
 */
export async function fetchViewerOrgs(
  token: string,
  login: string,
  fetchFn: typeof fetch = fetch,
): Promise<GraphqlResult<ViewerOrgs>> {
  const result = await graphql<OrgsData>(
    token,
    { query: ORGS_QUERY, variables: { login } },
    fetchFn,
  );
  if (!result.ok) return result;
  const nodes = result.data.viewer?.organizations?.nodes ?? [];
  const blocked = blockedOrgs(result.errors, (error) => {
    const index = orgIndex(error.path);
    return (index === null ? null : nodes[index]?.login) ?? namedOrg(error.message);
  });
  const orgs: OrgAccessEntry[] = nodes.flatMap((org) =>
    org ? [{ login: org.login, access: blocked.get(org.login) ?? "ok" }] : [],
  );
  for (const [org, access] of blocked) {
    if (!orgs.some((entry) => entry.login === org)) orgs.push({ login: org, access });
  }
  const teams = nodes.flatMap((org) =>
    org?.teams
      ? org.teams.nodes.flatMap((team) => (team ? [`${org.login}/${team.slug}`] : []))
      : [],
  );
  return { ok: true, data: { teams, orgs } };
}
