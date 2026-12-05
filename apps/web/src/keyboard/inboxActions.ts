// The sidebar's actions, part of the registry: filter the inbox, collapse a folder, and list or
// leave out the viewer's own pull requests.
import { OTHERS, YOU, type FilterKey } from "../inbox/filter.ts";
import { viewerLogin } from "../inbox/filterChoices.ts";
import { repoOf, shownGroups } from "../inbox/groups.ts";
import { anyFilter, clearFilters, filter, filteredInbox, inbox } from "../inbox/session.ts";
import { pullRequests } from "../pr/session.ts";
import { settings } from "../settings/session.ts";
import type { Action } from "./dispatch.ts";
import { overlay } from "./overlay.ts";

const inSettings = () => settings.store.get().open;

const shownInbox = () => inbox.store.get().inbox;

const hasItems = () => !inSettings() && (shownInbox()?.items.length ?? 0) > 0;

/** The folder `z` acts on: the one focused in the sidebar, else the open PR's, if it's shown. */
function folderTarget(): string | null {
  const focused = document.activeElement?.closest<HTMLElement>("[data-repo]")?.dataset.repo;
  const { open } = pullRequests.store.get();
  const repo = focused ?? (open ? repoOf(open) : null);
  return shownGroups(filteredInbox()).some((group) => group.repo === repo) ? repo : null;
}

interface Quick {
  id: string;
  words: string;
  key: FilterKey;
  value(): string | null;
}

/** A palette entry that turns one filter on, or off again. */
function quickFilter({ id, words, key, value }: Quick): Action {
  const on = () => value() !== null && filter.store.get()[key] === value();
  return {
    id,
    get title() {
      return on() ? `Remove the filter: ${words}` : `Filter the inbox: ${words}`;
    },
    scope: "global",
    when: () => hasItems() && value() !== null,
    run: () => filter.toggle(key, value()),
  };
}

export const inboxActions: readonly Action[] = [
  {
    id: "inbox.filter",
    title: "Filter the inbox",
    scope: "global",
    keys: ["/"],
    when: hasItems,
    run: () => overlay.toggle("filter"),
  },
  quickFilter({
    id: "inbox.filterMine",
    words: "your pull requests",
    key: "author",
    value: () => YOU,
  }),
  quickFilter({
    id: "inbox.filterOthers",
    words: "others' pull requests",
    key: "author",
    value: () => OTHERS,
  }),
  quickFilter({
    id: "inbox.filterRequested",
    words: "review requested from you",
    key: "reviewer",
    value: () => YOU,
  }),
  quickFilter({
    id: "inbox.filterAssigned",
    words: "assigned to you",
    key: "assignee",
    value: viewerLogin,
  }),
  {
    id: "inbox.clearFilters",
    title: "Clear the inbox filters",
    scope: "global",
    keys: ["Escape"],
    when: () => !inSettings() && anyFilter(),
    run: clearFilters,
  },
  {
    id: "inbox.toggleFolder",
    title: "Collapse or expand the repository's folder",
    scope: "global",
    keys: ["z"],
    when: () => !inSettings() && folderTarget() !== null,
    run: () => {
      const repo = folderTarget();
      if (repo) void inbox.toggleFolder(repo);
    },
  },
  {
    id: "inbox.toggleOwn",
    get title() {
      return shownInbox()?.layout.showOwn === false
        ? "Show your own pull requests"
        : "Hide your own pull requests";
    },
    scope: "global",
    when: () => shownInbox() !== null,
    run: () => void inbox.setShowOwn(shownInbox()?.layout.showOwn === false),
  },
];
