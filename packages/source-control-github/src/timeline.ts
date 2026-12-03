// A PR's timeline as the inbox reads it: review requests and their removals, ready-for-review, and
// assignments, in one connection so the inbox search stays at 1 point a page. Replayed for who is
// still requested and who is assigned. See docs/internals/04_github.md.
import { standingRequests, type RequestEvent } from "./waiting.ts";

const REVIEWER = `requestedReviewer { typename: __typename ... on User { login } ... on Team { slug organization { login } } }`;

const ASSIGNEE = `assignee { typename: __typename ... on User { login } }`;

// Assignment events ride in the same connection as the review requests, so the search costs the
// same 1 point a page that a separate `assignees` connection would double.
export const TIMELINE = (
  range: string,
) => `timelineItems(itemTypes: [REVIEW_REQUESTED_EVENT, REVIEW_REQUEST_REMOVED_EVENT, READY_FOR_REVIEW_EVENT, ASSIGNED_EVENT, UNASSIGNED_EVENT], ${range}) {
        pageInfo { hasPreviousPage startCursor }
        nodes { typename: __typename
          ... on ReviewRequestedEvent { createdAt ${REVIEWER} }
          ... on ReviewRequestRemovedEvent { createdAt ${REVIEWER} }
          ... on ReadyForReviewEvent { createdAt }
          ... on AssignedEvent { createdAt ${ASSIGNEE} }
          ... on UnassignedEvent { createdAt ${ASSIGNEE} }
        }
      }`;

interface Reviewer {
  typename?: string;
  login?: string;
  slug?: string;
  organization?: { login?: string };
}

interface TimelineEvent {
  typename: string;
  createdAt: string;
  /** On a review request or its removal. */
  requestedReviewer?: Reviewer | null;
  /** On an assignment or its removal. */
  assignee?: { typename?: string; login?: string } | null;
}

export interface Timeline {
  pageInfo?: { hasPreviousPage: boolean; startCursor: string | null };
  nodes: Array<TimelineEvent | null>;
}

const reviewerKey = (reviewer: Reviewer | null): string | null => {
  if (reviewer?.typename === "User" && reviewer.login) return `user:${reviewer.login}`;
  if (reviewer?.typename === "Team" && reviewer.slug && reviewer.organization?.login) {
    return `team:${reviewer.organization.login}/${reviewer.slug}`;
  }
  return null;
};

const REQUEST_KINDS: Record<string, RequestEvent["kind"]> = {
  ReviewRequestedEvent: "requested",
  ReviewRequestRemovedEvent: "removed",
};

/** `octo` for a user, `acme/web` for a team. */
const reviewerName = (key: string): string => key.slice(key.indexOf(":") + 1);

const ASSIGNED: Record<string, boolean> = { AssignedEvent: true, UnassignedEvent: false };

/** Who is assigned after replaying the assignment events, in the order they were assigned. */
function assigneesOf(events: TimelineEvent[]): string[] {
  const assigned = new Set<string>();
  for (const event of events.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const adds = ASSIGNED[event.typename];
    const login = event.assignee?.login;
    if (adds === undefined || !login) continue;
    if (adds) assigned.add(login);
    else assigned.delete(login);
  }
  return [...assigned];
}

export const toEvents = (nodes: Timeline["nodes"]): RequestEvent[] =>
  nodes.flatMap((node) => {
    const kind = node ? REQUEST_KINDS[node.typename] : undefined;
    if (!node || !kind) return [];
    return [{ kind, at: node.createdAt, reviewer: reviewerKey(node.requestedReviewer ?? null) }];
  });

/** The reviewers still requested and the assignees, from a PR's timeline, oldest event first. */
export function replay(nodes: Timeline["nodes"]): { reviewers: string[]; assignees: string[] } {
  const events = nodes.flatMap((event) => (event ? [event] : []));
  return {
    reviewers: [...standingRequests(toEvents(nodes)).keys()].map(reviewerName),
    assignees: assigneesOf(events),
  };
}
