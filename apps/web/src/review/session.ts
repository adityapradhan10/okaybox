// The app's one AI review section, bound to the real bridge and following the open PR.
import { useSyncExternalStore } from "react";

import { pullRequests } from "../pr/session.ts";
import { useStore } from "../store.ts";
import { createGistModel } from "./gistModel.ts";
import { createReviewModel } from "./reviewModel.ts";

export const review = createReviewModel(window.okaybox);

/** The open PR's gists, from reviewer runs. */
export const gists = createGistModel(window.okaybox);

pullRequests.store.subscribe(() => {
  const { open, pr } = pullRequests.store.get();
  review.follow(open, pr?.headSha ?? null);
  gists.follow(open);
});

export const useGistView = () => useStore(gists.store);

export const useReviewView = () => useStore(review.store);

/** The open PR's drafts, re-rendering only when they change. */
export const useDrafts = () =>
  useSyncExternalStore(review.store.subscribe, () => review.store.get().drafts);

/** Where the comment being written is, if it's on `headSha`. Typing in it doesn't change this. */
export const useComposerAt = (headSha: string) =>
  useSyncExternalStore(review.store.subscribe, () => {
    const { composer } = review.store.get();
    return composer?.headSha === headSha ? composer.at : null;
  });
