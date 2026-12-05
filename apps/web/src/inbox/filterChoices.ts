// What the sidebar's filter menu and the `/` picker offer: each repository, author, requested
// reviewer and assignee in the loaded inbox, with the ones on marked. Picking a choice that is on
// turns it off.
import type { Inbox } from "@okaybox/contracts";

import { session } from "../auth/session.ts";
import type { Action } from "../keyboard/dispatch.ts";
import type { Words } from "../keyboard/Palette.tsx";
import {
  FILTER_NAMES,
  filterChoices,
  OTHERS,
  valueLabel,
  YOU,
  type FilterKey,
  type InboxFilter,
} from "./filter.ts";
import { allGroups } from "./groups.ts";
import { clearFilters, filter as filterModel, inbox as model } from "./session.ts";

export const FILTER_WORDS: Words = {
  search: "Search filters",
  placeholder: "Type a repository, author, reviewer or assignee…",
  list: "Filters",
  empty: "No filter matches.",
};

export type Section = FilterKey | "repo";

export interface Choice {
  label: string;
  checked: boolean;
  pick(): void;
}

export const SECTION_NAMES: Record<Section, string> = { repo: "Repository", ...FILTER_NAMES };

/** The signed-in viewer's login. */
export function viewerLogin(): string | null {
  const auth = session.store.get().auth;
  return auth?.status === "signed-in" ? auth.login : null;
}

function repoChoices(inbox: Inbox | null): Choice[] {
  const only = inbox?.layout.only ?? null;
  return allGroups(inbox).map(({ repo, items }) => ({
    label: `${repo} · ${items.length}`,
    checked: repo === only,
    pick: () => void model.showOnly(repo === only ? null : repo),
  }));
}

/** Every choice, by section, from the inbox and filter now unless given. */
export function choices(
  inbox: Inbox | null = model.store.get().inbox,
  filter: InboxFilter = filterModel.store.get(),
  viewer: string | null = viewerLogin(),
): Record<Section, Choice[]> {
  const found = filterChoices(inbox?.items ?? [], viewer);
  const of = (key: FilterKey, values: string[]): Choice[] =>
    values.map((value) => ({
      label: valueLabel(value, viewer),
      checked: filter[key] === value,
      pick: () => filterModel.toggle(key, value),
    }));
  const mine = viewer && found.assignees.includes(viewer) ? [viewer] : [];
  return {
    repo: repoChoices(inbox),
    author: of("author", [YOU, OTHERS, ...found.authors]),
    reviewer: of("reviewer", [YOU, ...found.reviewers]),
    assignee: of("assignee", [...mine, ...found.assignees.filter((login) => login !== viewer)]),
  };
}

/** The `/` picker's entries: every choice as "Author: you", then Clear filters while one is on. */
export function pickerActions(on: boolean): Action[] {
  const all = choices();
  const entries = (Object.keys(all) as Section[]).flatMap((section) =>
    all[section].map((choice, i): Action => ({
      id: `filter.${section}.${i}`,
      title: `${SECTION_NAMES[section]}: ${choice.label}${choice.checked ? " · on" : ""}`,
      scope: "global",
      run: choice.pick,
    })),
  );
  const clear: Action = {
    id: "filter.clear",
    title: "Clear filters",
    scope: "global",
    run: clearFilters,
  };
  return on ? [clear, ...entries] : entries;
}
