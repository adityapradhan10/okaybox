// The viewer's choices about what the inbox lists, from settings.json: orgs whose
// pull requests stay out, and the sidebar's layout, which says whether their own
// pull requests are listed. Pure, so it's tested.
import type { InboxItem, InboxLayout } from "@okaybox/contracts";

import { DEFAULT_LAYOUT, type Settings } from "../settings/settingsFile.ts";
import { sameOrg } from "./orgs.ts";

export interface Choices {
  hiddenOrgs: string[];
  layout: InboxLayout;
}

export const NO_CHOICES: Choices = { hiddenOrgs: [], layout: DEFAULT_LAYOUT };

export const choicesIn = (settings: Settings): Choices => ({
  hiddenOrgs: settings.hiddenOrgs,
  layout: settings.inbox,
});

export const isHidden = ({ hiddenOrgs }: Choices, org: string) =>
  hiddenOrgs.some((hidden) => sameOrg(hidden, org));

/** The PRs the viewer chose to see: none from hidden orgs, and their own only with `showOwn`. */
export const listed = (choices: Choices, items: InboxItem[]): InboxItem[] =>
  items.filter(
    (item) => !isHidden(choices, item.ref.owner) && (choices.layout.showOwn || item.own !== true),
  );

/** The hidden orgs after hiding or showing `org`, which GitHub matches ignoring case. */
export function withOrg(hiddenOrgs: string[], org: string, hidden: boolean): string[] {
  const others = hiddenOrgs.filter((name) => !sameOrg(name, org));
  return hidden ? [...others, org] : others;
}
