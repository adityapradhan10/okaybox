// The open pull request for the UI. A PR opens from the renderer's cache when it
// has one, else from main; then one conditional check asks GitHub whether it
// changed. New commits wait behind a reload bar instead of swapping the PR.
// Viewed marks show at once and go to GitHub behind them.
import type { DesktopBridge, PullRequest, PullRequestRef } from "@okaybox/contracts";

import { createStore, type Store } from "../store.ts";
import { mark } from "./perf.ts";
import { createViewedSync, type ViewedFile } from "./viewed.ts";

export interface PullRequestView {
  /** The PR on screen; null shows the overview. */
  open: PullRequestRef | null;
  /** Its detail, once fetched. */
  pr: PullRequest | null;
  loading: boolean;
  error: string | null;
  /** The head commit GitHub reported at the last check. */
  latestHead: string | null;
  /** Why the last viewed mark didn't reach GitHub. */
  viewedError: string | null;
}

export interface PullRequestModel {
  store: Store<PullRequestView>;
  open(ref: PullRequestRef): Promise<void>;
  close(): void;
  /** Fetches the open PR again, taking in new commits. */
  reload(): Promise<void>;
  /** Asks GitHub what changed, such as after posting a review. New commits still wait for `reload`. */
  recheck(): Promise<void>;
  /** Marks one of the open PR's files viewed, or unmarks it, here and on GitHub. */
  toggleViewed(path: string): Promise<void>;
  /** Forgets every PR, for a new viewer. */
  reset(): void;
}

const CLOSED: PullRequestView = {
  open: null,
  pr: null,
  loading: false,
  error: null,
  latestHead: null,
  viewedError: null,
};

export const keyOf = (ref: PullRequestRef) => `${ref.owner}/${ref.repo}#${ref.number}`;

export function createPullRequestModel(bridge: DesktopBridge["pullRequest"]): PullRequestModel {
  const store = createStore<PullRequestView>(CLOSED);
  const cache = new Map<string, PullRequest>();
  const patch = (change: Partial<PullRequestView>) => store.set({ ...store.get(), ...change });
  /** False once another PR was opened, or this one closed. */
  const stillOpen = (ref: PullRequestRef) => {
    const open = store.get().open;
    return open !== null && keyOf(open) === keyOf(ref);
  };

  const fetched = (ref: PullRequestRef, pr: PullRequest) => {
    cache.set(keyOf(ref), pr);
    if (stillOpen(ref)) patch({ pr, loading: false, error: null });
  };

  const load = async (ref: PullRequestRef, fetch: typeof bridge.get) => {
    const result = await fetch(ref);
    if (result.ok) fetched(ref, result.value);
    else if (stillOpen(ref)) patch({ loading: false, error: result.error.message });
    return result.ok;
  };

  /** The PR with one file shown viewed or not, here and in the cache. */
  const show = ({ ref, path }: ViewedFile, viewed: boolean) => {
    const pr = cache.get(keyOf(ref));
    const file = pr?.files.find((entry) => entry.path === path);
    if (!pr || !file || file.viewed === viewed) return;
    const files = pr.files.map((entry) => (entry === file ? { ...file, viewed } : entry));
    const next = { ...pr, files };
    cache.set(keyOf(ref), next);
    if (stillOpen(ref) && store.get().pr === pr) patch({ pr: next });
  };

  const viewed = createViewedSync({
    send: ({ ref, path }, to) => bridge.setViewed(ref, path, to),
    show,
    failed: ({ ref, path }, to, message) => {
      const verb = to ? "mark" : "unmark";
      if (stillOpen(ref)) patch({ viewedError: `Couldn't ${verb} ${path} viewed: ${message}` });
    },
  });

  /** Asks GitHub whether the PR changed. Other changes come in quietly; new commits wait. */
  const check = async (ref: PullRequestRef) => {
    const result = await bridge.check(ref);
    if (!result.ok || !stillOpen(ref)) return;
    const { changed, headSha } = result.value;
    patch({ latestHead: headSha });
    if (changed && headSha === store.get().pr?.headSha) await load(ref, bridge.refresh);
  };

  return {
    store,
    async open(ref) {
      const cached = cache.get(keyOf(ref)) ?? null;
      if (cached) mark("pr-open");
      store.set({ ...CLOSED, open: ref, pr: cached, loading: cached === null });
      if (cached || (await load(ref, bridge.get))) await check(ref);
    },
    close: () => store.set(CLOSED),
    async reload() {
      const { open } = store.get();
      if (!open) return;
      patch({ loading: true });
      const loaded = await load(open, bridge.refresh);
      if (loaded && stillOpen(open)) patch({ latestHead: store.get().pr?.headSha ?? null });
    },
    async recheck() {
      const { open } = store.get();
      if (open) await check(open);
    },
    toggleViewed(path) {
      const { open, pr } = store.get();
      const file = pr?.files.find((entry) => entry.path === path);
      if (!open || !file) return Promise.resolve();
      patch({ viewedError: null });
      return viewed.set({ ref: open, path }, !file.viewed, file.viewed);
    },
    reset() {
      viewed.reset();
      cache.clear();
      store.set(CLOSED);
    },
  };
}
