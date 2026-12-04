// When the inbox may next refresh on its own, after GitHub said no or the
// budget runs low. Follows GitHub's documented back-off: wait for the reset
// time or `retry-after` when given, else 60 s, doubling after each further
// failure up to 15 min; one more failure after that stops the background
// refresh until the viewer refreshes by hand.
import type { RateBudget } from "@okaybox/source-control-github";

export interface Backoff {
  /** Failures in a row. */
  failures: number;
  /** No background refresh before this time, in ms. */
  retryAt: number | null;
  /** Background refresh has given up until a refresh by hand succeeds. */
  stopped: boolean;
}

export const NO_BACKOFF: Backoff = { failures: 0, retryAt: null, stopped: false };

const FIRST_WAIT = 60_000;
const MAX_WAIT = 15 * 60_000;
/** 60 s, 2, 4, 8, then 15 min: the failure after that stops. */
const MAX_FAILURES = 5;
/** Below this share of the hourly budget, wait for it to refill. */
const LOW_BUDGET = 0.1;

/** After a failed refresh. `retryAt` is GitHub's own answer, when it gave one. */
export function afterFailure(prev: Backoff, retryAt: number | null, now: number): Backoff {
  const failures = prev.failures + 1;
  if (failures > MAX_FAILURES) return { failures, retryAt: null, stopped: true };
  const wait = Math.min(FIRST_WAIT * 2 ** (failures - 1), MAX_WAIT);
  return { failures, retryAt: retryAt ?? now + wait, stopped: false };
}

/** After a refresh that worked: clear the back-off, but wait for a refill if the budget is low. */
export function afterSuccess(budget: RateBudget | null): Backoff {
  const low = budget !== null && budget.remaining < budget.limit * LOW_BUDGET;
  return low ? { ...NO_BACKOFF, retryAt: budget.resetAt } : NO_BACKOFF;
}
