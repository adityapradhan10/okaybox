// How long a PR has waited on the viewer: replay its review-request timeline
// and take the newest request still standing for the viewer or one of their
// teams. See docs/internals/04_github.md (traps: waiting time).

export interface RequestEvent {
  kind: "requested" | "removed";
  at: string;
  /** `user:<login>` or `team:<org>/<slug>`; null when GitHub hides the reviewer. */
  reviewer: string | null;
}

export interface Waiting {
  since: string;
  approximate: boolean;
}

const newest = (times: string[]): string | undefined => times.toSorted().at(-1);

/**
 * @param mine the viewer's reviewer keys: `user:<login>` and each `team:<org>/<slug>`
 * @param openedAt fallback when nothing in the timeline matches
 */
/** Each reviewer whose request still stands after `events`, with when it was made. */
export function standingRequests(events: RequestEvent[]): Map<string, string> {
  const standing = new Map<string, string>();
  for (const event of events.toSorted((a, b) => a.at.localeCompare(b.at))) {
    if (event.reviewer === null) continue;
    if (event.kind === "requested") standing.set(event.reviewer, event.at);
    else standing.delete(event.reviewer);
  }
  return standing;
}

export function waitingSince(events: RequestEvent[], mine: Set<string>, openedAt: string): Waiting {
  const entries = [...standingRequests(events)];
  const forViewer = newest(entries.filter(([who]) => mine.has(who)).map(([, at]) => at));
  if (forViewer) return { since: forViewer, approximate: false };
  const forAnyTeam = newest(entries.filter(([who]) => who.startsWith("team:")).map(([, at]) => at));
  return { since: forAnyTeam ?? openedAt, approximate: true };
}
