// Back and forward through the places the viewer went: the overview, a PR, or a Settings section.
// The header's buttons and the palette go through here. Opening the diff or a dialog isn't a place.
import type { PullRequestRef } from "@okaybox/contracts";

import type { PullRequestModel } from "../pr/prModel.ts";
import { keyOf } from "../pr/prModel.ts";
import type { SectionId, SettingsModel } from "../settings/settingsModel.ts";
import { createStore, type Store } from "../store.ts";

export type Place =
  | { kind: "overview" }
  | { kind: "pr"; ref: PullRequestRef }
  | { kind: "settings"; section: SectionId };

export interface HistoryView {
  places: readonly Place[];
  /** The current place's index in `places`. */
  at: number;
}

export interface Navigation {
  store: Store<HistoryView>;
  /** Goes one place back (-1) or forward (1). Does nothing at either end. */
  go(step: 1 | -1): void;
  /** Forgets every place but the current one, for a new viewer. */
  reset(): void;
}

/** How many places back the viewer can go. */
const LIMIT = 100;

const keyOfPlace = (place: Place | undefined): string => {
  if (place?.kind === "pr") return `pr:${keyOf(place.ref)}`;
  if (place?.kind === "settings") return `settings:${place.section}`;
  return "overview";
};

export const canGo = ({ places, at }: HistoryView, step: 1 | -1): boolean =>
  places[at + step] !== undefined;

type Models = { pr: Pick<PullRequestModel, "store" | "open" | "close">; settings: SettingsModel };

/** Records each move between places from the PR and Settings models, and walks them back. */
export function createNavigation({ pr, settings }: Models): Navigation {
  /** Settings covers the PR, so it's the place while open. */
  const here = (): Place => {
    const { open, section } = settings.store.get();
    if (open) return { kind: "settings", section };
    const ref = pr.store.get().open;
    return ref ? { kind: "pr", ref } : { kind: "overview" };
  };
  const store = createStore<HistoryView>({ places: [here()], at: 0 });
  let going = false;

  const visit = () => {
    const { places, at } = store.get();
    const place = here();
    if (going || keyOfPlace(places[at]) === keyOfPlace(place)) return;
    const kept = [...places.slice(0, at + 1), place].slice(-LIMIT);
    store.set({ places: kept, at: kept.length - 1 });
  };
  pr.store.subscribe(visit);
  settings.store.subscribe(visit);

  /** The PR first, while Settings may still cover it, so no place between is recorded. */
  const show = (place: Place) => {
    if (place.kind === "settings") {
      settings.open(place.section);
      return;
    }
    const open = pr.store.get().open;
    if (place.kind === "overview") pr.close();
    else if (!open || keyOf(open) !== keyOf(place.ref)) void pr.open(place.ref);
    settings.close();
  };

  return {
    store,
    go(step) {
      const { places, at } = store.get();
      const place = places[at + step];
      if (!place) return;
      store.set({ places, at: at + step });
      going = true;
      try {
        show(place);
      } finally {
        going = false;
      }
    },
    reset: () => store.set({ places: [here()], at: 0 }),
  };
}
