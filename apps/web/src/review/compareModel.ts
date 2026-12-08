// The review model's actions on the compare view.
import type { Tab } from "./tabs.ts";
import { toggledIn, type ReviewView } from "./view.ts";

export interface CompareModel {
  /** Switches between the drafts list and the compare view, which opens on All. */
  toggleCompare(): void;
  showTab(tab: Tab): void;
  /** Shows each reviewer's wording of a draft, or hides it. */
  toggleWording(id: string): void;
}

export const compareModel = (
  patch: (change: (view: ReviewView) => Partial<ReviewView>) => void,
): CompareModel => ({
  toggleCompare: () => patch(({ tab }) => ({ tab: tab ? null : "all" })),
  showTab: (tab) => patch(() => ({ tab })),
  toggleWording: (id) => patch(({ wording }) => ({ current: id, wording: toggledIn(wording, id) })),
});
