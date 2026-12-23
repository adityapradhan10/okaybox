// The open PR's gists: each reviewer's latest, from main. They're loaded when the PR opens and
// again when a run adds drafts, since a run's gist arrives with them.
import type { DesktopBridge, Gist, PullRequestRef, ReviewerId } from "@okaybox/contracts";

import { keyOf } from "../pr/prModel.ts";
import { createStore, type Store } from "../store.ts";

type Bridge = {
  reviewers: Pick<DesktopBridge["reviewers"], "gists">;
  drafts: Pick<DesktopBridge["drafts"], "onChange">;
};

export interface GistView {
  /** The PR they're for. */
  open: PullRequestRef | null;
  /** Newest first. */
  gists: Gist[];
  /** The reviewer whose gist shows; null shows the newest. */
  chosen: ReviewerId | null;
}

export interface GistModel {
  store: Store<GistView>;
  follow(open: PullRequestRef | null): void;
  /** Shows the next reviewer's gist, when there are two or more. */
  switch(): void;
  choose(reviewer: ReviewerId): void;
}

/** The gist on screen: the chosen reviewer's, or the newest. */
export const shownGist = ({ gists, chosen }: GistView): Gist | null =>
  gists.find((gist) => gist.reviewer === chosen) ?? gists[0] ?? null;

export function createGistModel(bridge: Bridge): GistModel {
  const store = createStore<GistView>({ open: null, gists: [], chosen: null });
  const isOpen = (ref: PullRequestRef) => {
    const { open } = store.get();
    return open !== null && keyOf(open) === keyOf(ref);
  };

  async function load(ref: PullRequestRef) {
    const result = await bridge.reviewers.gists(ref);
    if (!isOpen(ref)) return;
    store.set({ ...store.get(), gists: result.ok ? result.value : [] });
  }

  bridge.drafts.onChange((ref) => {
    if (isOpen(ref)) void load(ref);
  });

  return {
    store,
    follow(open) {
      const shown = store.get().open;
      if (open && shown && keyOf(open) === keyOf(shown)) return;
      store.set({ open, gists: [], chosen: null });
      if (open) void load(open);
    },
    switch() {
      const view = store.get();
      const shown = shownGist(view);
      const at = shown ? view.gists.indexOf(shown) : -1;
      const next = view.gists[(at + 1) % view.gists.length];
      if (next) store.set({ ...view, chosen: next.reviewer });
    },
    choose(reviewer) {
      store.set({ ...store.get(), chosen: reviewer });
    },
  };
}
