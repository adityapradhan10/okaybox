// Settings' own actions in the registry: Reviewers' check and switches, and the theme.
import { THEMES } from "@okaybox/contracts";

import { reviewerSettings, settings, theme } from "../settings/session.ts";
import { THEME_LABELS } from "../settings/themeModel.ts";
import type { Action } from "./dispatch.ts";

export const inSettings = () => settings.store.get().open;

const onReviewers = () => inSettings() && settings.store.get().section === "reviewers";

/** The reviewer in Settings → Reviewers at `slot`, while that section is open. */
const reviewerAt = (slot: number) =>
  onReviewers() ? reviewerSettings.store.get().reviewers?.[slot] : undefined;

/** Settings → Reviewers: Check again, and a switch per reviewer by its place in the list. */
export const reviewerSettingsActions: readonly Action[] = [
  {
    // Before inbox.refresh: on this section, `R` checks the reviewers instead.
    id: "settings.reviewers.check",
    title: "Check reviewers again",
    scope: "global",
    keys: ["R"],
    // Live while a check runs too, so a second R never falls through to refreshing the inbox.
    when: onReviewers,
    run: () => void reviewerSettings.check(),
  },
  ...[0, 1, 2].map((slot): Action => ({
    id: `settings.reviewers.toggle.${slot + 1}`,
    get title() {
      return `Turn ${reviewerAt(slot)?.label ?? `reviewer ${slot + 1}`} on or off`;
    },
    scope: "global",
    keys: [String(slot + 1)],
    when: () => reviewerAt(slot) !== undefined,
    run: () => void reviewerSettings.toggle(reviewerAt(slot)?.id ?? ""),
  })),
];

/** Settings → Appearance's colour scheme, from the palette or a key the viewer gives it. */
export const themeActions: readonly Action[] = THEMES.map((id) => ({
  id: `settings.theme.${id}`,
  title: `Color scheme: ${THEME_LABELS[id]}`,
  scope: "global",
  when: () => theme.store.get().theme !== id,
  run: () => void theme.set(id),
}));
