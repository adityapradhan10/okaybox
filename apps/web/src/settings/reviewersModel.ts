// Settings → Reviewers: each reviewer's state, its on/off switch and how often the viewer discards
// its drafts. Reads only what main says about each reviewer, never its name.
import type { DesktopBridge, DiscardRate, ReviewerStatus } from "@okaybox/contracts";

import { waited } from "../inbox/format.ts";
import { createStore, type Store } from "../store.ts";

interface ReviewersView {
  /** Null until the first check answers. */
  reviewers: ReviewerStatus[] | null;
  checking: boolean;
  /** When the last check answered, in ms; null before it has. */
  checkedAt: number | null;
  /** Why the last check or switch failed. */
  error: string | null;
}

export interface ReviewersModel {
  store: Store<ReviewersView>;
  /** Asks main again whether each reviewer is installed and signed in. */
  check(): Promise<void>;
  /** Turns a reviewer on or off: at once, and back if main can't save it. */
  toggle(id: string): Promise<void>;
}

export function createReviewersModel(
  bridge: Pick<DesktopBridge["reviewers"], "status" | "setEnabled">,
  now: () => number = Date.now,
): ReviewersModel {
  const store = createStore<ReviewersView>({
    reviewers: null,
    checking: false,
    checkedAt: null,
    error: null,
  });

  const setEnabled = (id: string, enabled: boolean) => {
    const reviewers = store.get().reviewers?.map((r) => (r.id === id ? { ...r, enabled } : r));
    store.set({ ...store.get(), reviewers: reviewers ?? null });
  };

  return {
    store,
    async check() {
      if (store.get().checking) return;
      store.set({ ...store.get(), checking: true });
      const result = await bridge.status();
      store.set(
        result.ok
          ? { reviewers: result.value, checking: false, checkedAt: now(), error: null }
          : { ...store.get(), checking: false, error: result.error.message },
      );
    },
    async toggle(id) {
      const reviewer = store.get().reviewers?.find((r) => r.id === id);
      if (!reviewer) return;
      const enabled = !reviewer.enabled;
      setEnabled(id, enabled);
      const result = await bridge.setEnabled(id, enabled);
      if (result.ok) {
        store.set({ ...store.get(), error: null });
        return;
      }
      setEnabled(id, !enabled);
      store.set({ ...store.get(), error: result.error.message });
    },
  };
}

/**
 * What a reviewer's row says about it: whether it can run, and the terminal command that fixes what's
 * missing. `ready` is false for anything the viewer has to fix.
 */
export function reviewerState(reviewer: ReviewerStatus): {
  status: string;
  ready: boolean;
  fix?: { before: string; command: string };
} {
  const { installed, signedIn, installCommand, signInCommand } = reviewer;
  if (!installed) {
    return {
      status: "Not installed",
      ready: false,
      ...(installCommand ? { fix: { before: "Install it with", command: installCommand } } : {}),
    };
  }
  if (!signedIn) {
    return {
      status: "Signed out",
      ready: false,
      ...(signInCommand ? { fix: { before: "Sign in with", command: signInCommand } } : {}),
    };
  }
  return { status: "Signed in", ready: true };
}

/** The muted line under a reviewer's name: its state, and what holds it back on this machine. */
export const statusLine = (reviewer: ReviewerStatus): string =>
  [reviewerState(reviewer).status, reviewer.limit?.label].filter(Boolean).join(" · ");

/** "You discarded 12 of its last 50 drafts". */
export const discardLine = ({ discarded, decided }: DiscardRate): string =>
  `You discarded ${discarded} of its last ${decided} drafts`;

/** "Checked just now", "Checked 5m ago". */
export const checkedLine = (checkedAt: number, now: number): string =>
  now - checkedAt < 60_000
    ? "Checked just now"
    : `Checked ${waited(new Date(checkedAt).toISOString(), now)} ago`;
