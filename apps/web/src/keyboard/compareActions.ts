// The compare view's actions, part of the AI review section's.
import { showTab } from "../pr/tabs.ts";
import { review } from "../review/session.ts";
import { inTab, tabsIn, whyNotCompare } from "../review/view.ts";
import type { Action } from "./dispatch.ts";

const view = () => review.store.get();
const picking = () => view().picker !== null;

/** The compare view's tabs with keys: All, Agreed and two reviewers. Further tabs are in the palette. */
const TAB_KEYS = ["1", "2", "3", "4"];

const comparing = () => !picking() && view().tab !== null;

const tabAt = (slot: number) => (comparing() ? tabsIn(view())[slot] : undefined);

const tabActions = [...TAB_KEYS, undefined].map((key, slot): Action => ({
  id: `compare.tab.${slot + 1}`,
  get title() {
    return `Compare: ${tabAt(slot)?.label ?? `tab ${slot + 1}`}`;
  },
  scope: "drafts",
  ...(key ? { keys: [key] } : {}),
  when: () => tabAt(slot) !== undefined,
  run: () => {
    const shown = tabAt(slot);
    if (shown) review.showTab(shown.tab);
  },
}));

/** The draft in the compare view's list whose row has focus, if a reviewer raised it. */
function focusedFinding(): string | undefined {
  if (!comparing()) return undefined;
  const row = document.activeElement?.closest<HTMLElement>("[data-place=list][data-draft]");
  const draft = inTab(view()).find(({ id }) => id === row?.dataset.draft);
  return draft && draft.sources.length > 0 ? draft.id : undefined;
}

export const compareActions: readonly Action[] = [
  {
    id: "compare.toggle",
    title: "Compare reviewers, or go back to the drafts list",
    scope: "drafts",
    keys: ["v"],
    when: () => !picking() && (view().tab !== null || whyNotCompare(view()) === null),
    run: () => {
      showTab("overview");
      review.toggleCompare();
    },
  },
  ...tabActions,
  {
    id: "drafts.wording",
    title: "Show or hide each reviewer's wording",
    scope: "drafts",
    keys: ["Enter"],
    when: () => focusedFinding() !== undefined,
    run: () => review.toggleWording(focusedFinding() ?? ""),
  },
];
