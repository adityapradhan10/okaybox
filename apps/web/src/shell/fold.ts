// Whether the sidebar is hidden ("folded"). It hides on its own while the diff shows, to make room,
// so the viewer's choice is kept apart for each layout: hiding it beside the diff doesn't hide it
// once the diff closes.
import { createStore, type Store } from "../store.ts";

interface FoldView {
  /** Folded while the diff is closed. */
  folded: boolean;
  /** Folded while the diff shows. */
  besideDiff: boolean;
}

export interface Fold {
  store: Store<FoldView>;
  toggle(diff: boolean): void;
}

export const isFolded = (view: FoldView, diff: boolean): boolean =>
  diff ? view.besideDiff : view.folded;

export function createFold(): Fold {
  const store = createStore<FoldView>({ folded: false, besideDiff: true });
  return {
    store,
    toggle(diff) {
      const view = store.get();
      store.set(
        diff ? { ...view, besideDiff: !view.besideDiff } : { ...view, folded: !view.folded },
      );
    },
  };
}
