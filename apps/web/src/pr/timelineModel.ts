// The Timeline tab's data: asked of main the first time the tab shows a PR, never when the PR
// opens, so opening a PR stays one query. Main keeps it with the PR; a fetched PR (a reload, or a
// change found by the check) is a new object here, and its timeline is asked for again.
import type { DesktopBridge, PullRequest, PullRequestTimeline } from "@okaybox/contracts";

import { createStore, type Store } from "../store.ts";
import { keyOf } from "./prModel.ts";

export interface TimelineView {
  /** The PR it was asked for. */
  pr: PullRequest | null;
  /** Kept while the same PR's timeline loads again, so the list doesn't blank. */
  timeline: PullRequestTimeline | null;
  loading: boolean;
  error: string | null;
}

export interface TimelineModel {
  store: Store<TimelineView>;
  /** Asks for the PR's timeline unless it's the one shown. */
  load(pr: PullRequest): Promise<void>;
  /** Asks again after a failure. */
  retry(): Promise<void>;
  reset(): void;
}

const EMPTY: TimelineView = { pr: null, timeline: null, loading: false, error: null };

export function createTimelineModel(
  bridge: Pick<DesktopBridge["pullRequest"], "timeline">,
): TimelineModel {
  const store = createStore<TimelineView>(EMPTY);

  const fetchFor = async (pr: PullRequest) => {
    const shown = store.get();
    const same = shown.pr !== null && keyOf(shown.pr.ref) === keyOf(pr.ref);
    store.set({ pr, timeline: same ? shown.timeline : null, loading: true, error: null });
    const result = await bridge.timeline(pr.ref);
    if (store.get().pr !== pr) return;
    store.set(
      result.ok
        ? { pr, timeline: result.value, loading: false, error: null }
        : { ...store.get(), loading: false, error: result.error.message },
    );
  };

  return {
    store,
    load: (pr) => (store.get().pr === pr ? Promise.resolve() : fetchFor(pr)),
    retry() {
      const { pr } = store.get();
      return pr ? fetchFor(pr) : Promise.resolve();
    },
    reset: () => store.set(EMPTY),
  };
}
