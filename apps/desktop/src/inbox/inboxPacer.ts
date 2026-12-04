// When the inbox refreshes on its own: every 2 min while the window is
// focused, every 10 min while it isn't, and on focus if the last refresh is
// more than 30 s old. Paused while the system sleeps; skipped while offline.
// The service decides whether a refresh may run (back-off); this only times
// them. See docs/internals/04_github.md.
import type { InboxService } from "./inboxService.ts";

export interface PacerDeps {
  inbox: Pick<InboxService, "refreshInBackground" | "pacing">;
  now(): number;
  online(): boolean;
  setTimer(run: () => void, ms: number): unknown;
  clearTimer(timer: unknown): void;
}

export interface InboxPacer {
  focus(): void;
  blur(): void;
  suspend(): void;
  resume(): void;
}

const FOCUSED = 2 * 60_000;
const UNFOCUSED = 10 * 60_000;
const FOCUS_GAP = 30_000;

export function createInboxPacer(deps: PacerDeps): InboxPacer {
  let focused = true;
  let asleep = false;
  let timer: unknown = null;
  // When this pacer last tried, so a skipped refresh (signed out, backing off) waits a full gap.
  let lastTry = deps.now();

  /** When the next background refresh is due. */
  const dueAt = (gap: number) => {
    const { lastAttemptAt, retryAt } = deps.inbox.pacing();
    return Math.max(Math.max(lastAttemptAt ?? 0, lastTry) + gap, retryAt ?? 0);
  };

  const schedule = () => {
    deps.clearTimer(timer);
    timer = null;
    if (asleep) return;
    timer = deps.setTimer(tick, Math.max(0, dueAt(focused ? FOCUSED : UNFOCUSED) - deps.now()));
  };

  // A refresh by hand may have moved the due time since this timer was set.
  function tick() {
    timer = null;
    if (deps.now() < dueAt(focused ? FOCUSED : UNFOCUSED)) return schedule();
    void refreshThenSchedule();
  }

  const refreshThenSchedule = async () => {
    lastTry = deps.now();
    // An unexpected throw must not end background refresh: the next tick tries again.
    if (deps.online()) await deps.inbox.refreshInBackground().catch(() => undefined);
    schedule();
  };

  /** Refresh now if the last one is old enough, else just keep the timer. */
  const refreshIfStale = () => {
    const { lastAttemptAt } = deps.inbox.pacing();
    if (lastAttemptAt === null || deps.now() - lastAttemptAt > FOCUS_GAP) {
      deps.clearTimer(timer);
      void refreshThenSchedule();
    } else schedule();
  };

  schedule();
  return {
    focus() {
      focused = true;
      if (!asleep) refreshIfStale();
    },
    blur() {
      focused = false;
      schedule();
    },
    suspend() {
      asleep = true;
      schedule();
    },
    resume() {
      asleep = false;
      refreshIfStale();
    },
  };
}
