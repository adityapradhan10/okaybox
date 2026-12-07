// Where `J` and `K` go from the open PR: through the sidebar's open folders.
import type { Inbox, InboxItem, PullRequestRef } from "@okaybox/contracts";

import { navigable } from "../inbox/groups.ts";
import { keyOf } from "./prModel.ts";

/** The PR after (step 1) or before (step -1) the open one. With none open, the first or last. */
export function neighbour(
  inbox: Inbox | null,
  open: PullRequestRef | null,
  step: 1 | -1,
): InboxItem | null {
  const items = navigable(inbox, open);
  const at = open ? items.findIndex((item) => keyOf(item.ref) === keyOf(open)) : -1;
  if (at === -1) return (step === 1 ? items[0] : items.at(-1)) ?? null;
  return items[at + step] ?? null;
}
