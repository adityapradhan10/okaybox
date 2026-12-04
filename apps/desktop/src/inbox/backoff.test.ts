import { describe, expect, it } from "vitest";

import { afterFailure, afterSuccess, NO_BACKOFF, type Backoff } from "./backoff.ts";

const MINUTE = 60_000;

describe("back-off", () => {
  it("waits 60 s, doubling to 15 min, then stops", () => {
    const waits: Array<number | null> = [];
    let state: Backoff = NO_BACKOFF;
    for (let i = 0; i < 6; i += 1) {
      state = afterFailure(state, null, 0);
      waits.push(state.retryAt);
    }
    expect(waits).toEqual([...[1, 2, 4, 8, 15].map((m) => m * MINUTE), null]);
    expect(state.stopped).toBe(true);
  });

  it("waits for GitHub's own retry time when it gives one", () => {
    expect(afterFailure(NO_BACKOFF, 5 * MINUTE, 0)).toEqual({
      failures: 1,
      retryAt: 5 * MINUTE,
      stopped: false,
    });
  });

  it("clears after a refresh that worked", () => {
    expect(afterSuccess(null)).toEqual(NO_BACKOFF);
    expect(afterSuccess({ limit: 5000, remaining: 600, resetAt: 9 })).toEqual(NO_BACKOFF);
  });

  it("waits for the budget to refill when it runs low", () => {
    expect(afterSuccess({ limit: 5000, remaining: 499, resetAt: 9 })).toEqual({
      ...NO_BACKOFF,
      retryAt: 9,
    });
  });
});
