// The sidebar's filters on the loaded inbox: by author, requested reviewer and assignee. The
// repository filter is the layout's `only`, which main keeps in settings.json; these last until the
// app closes. Pure, so it's tested.
import type { Inbox, InboxItem } from "@okaybox/contracts";

import { createStore, type Store } from "../store.ts";

/** The viewer, as an author or reviewer. A login never starts with "@". */
export const YOU = "@you";
/** Anyone but the viewer, as an author. */
export const OTHERS = "@others";

export interface InboxFilter {
  /** YOU, OTHERS or a login. */
  author: string | null;
  /** YOU (the viewer's review is requested) or a login or `org/team` still requested. */
  reviewer: string | null;
  /** A login. */
  assignee: string | null;
}

export type FilterKey = keyof InboxFilter;

export const NO_FILTER: InboxFilter = { author: null, reviewer: null, assignee: null };

export const FILTER_NAMES: Record<FilterKey, string> = {
  author: "Author",
  reviewer: "Reviewer",
  assignee: "Assignee",
};

const byAuthor = (item: InboxItem, author: string) => {
  if (author === YOU) return item.own;
  if (author === OTHERS) return !item.own;
  return item.author === author;
};

/** Every PR not requesting the viewer's review is their own, so YOU is "not own". */
const byReviewer = (item: InboxItem, reviewer: string) =>
  reviewer === YOU ? !item.own : item.reviewers.includes(reviewer);

export const matches = (item: InboxItem, filter: InboxFilter): boolean =>
  (filter.author === null || byAuthor(item, filter.author)) &&
  (filter.reviewer === null || byReviewer(item, filter.reviewer)) &&
  (filter.assignee === null || item.assignees.includes(filter.assignee));

/** The inbox with only the PRs `filter` keeps, for what lists, counts and steps through them. */
export const applyFilter = (inbox: Inbox | null, filter: InboxFilter): Inbox | null =>
  inbox && isFiltered(filter)
    ? { ...inbox, items: inbox.items.filter((item) => matches(item, filter)) }
    : inbox;

export const isFiltered = (filter: InboxFilter): boolean =>
  filter.author !== null || filter.reviewer !== null || filter.assignee !== null;

const sortedUnique = (values: string[]) =>
  [...new Set(values)].toSorted((a, b) => a.localeCompare(b));

/** The logins each filter can pick from the loaded PRs, the viewer's own left to YOU. */
export function filterChoices(items: readonly InboxItem[], viewer: string | null) {
  const others = (logins: string[]) => sortedUnique(logins.filter((login) => login !== viewer));
  return {
    authors: others(items.filter((item) => !item.own).map((item) => item.author)),
    reviewers: others(items.flatMap((item) => item.reviewers)),
    assignees: sortedUnique(items.flatMap((item) => item.assignees)),
  };
}

/** A filter's value as the viewer reads it: "you", "others", or the login. */
export function valueLabel(value: string, viewer: string | null): string {
  if (value === YOU || value === viewer) return "you";
  return value === OTHERS ? "others" : value;
}

export interface FilterModel {
  store: Store<InboxFilter>;
  /** Sets one filter, or turns it off with null. Setting the value it has turns it off. */
  toggle(key: FilterKey, value: string | null): void;
  clear(): void;
}

export function createFilterModel(): FilterModel {
  const store = createStore<InboxFilter>(NO_FILTER);
  return {
    store,
    toggle(key, value) {
      const now = store.get();
      store.set({ ...now, [key]: now[key] === value ? null : value });
    },
    clear: () => store.set(NO_FILTER),
  };
}
