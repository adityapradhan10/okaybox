import type { Result } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { createInboxPacer } from "./inboxPacer.ts";
import type { Pacing } from "./inboxService.ts";

const MINUTE = 60_000;
const settle = () => new Promise((r) => setTimeout(r, 0));

function setup(options: { online?: boolean; throws?: boolean } = {}) {
  const clock = { now: 0 };
  const pacing: Pacing = { lastAttemptAt: null, retryAt: null };
  const refreshes: number[] = [];
  let timer: { run: () => void; at: number } | null = null;
  const pacer = createInboxPacer({
    inbox: {
      pacing: () => ({ ...pacing }),
      refreshInBackground: async (): Promise<Result<void>> => {
        refreshes.push(clock.now);
        pacing.lastAttemptAt = clock.now;
        if (options.throws) throw new Error("unexpected answer");
        return { ok: true, value: undefined };
      },
    },
    now: () => clock.now,
    online: () => options.online ?? true,
    setTimer: (run, ms) => (timer = { run, at: clock.now + ms }),
    clearTimer: (handle) => {
      if (handle === timer) timer = null;
    },
  });
  /** Moves the clock to the next timer and runs it. */
  const fire = async () => {
    const next = timer;
    if (!next) throw new Error("no timer set");
    clock.now = next.at;
    next.run();
    await settle();
  };
  return { clock, pacing, refreshes, pacer, fire, timerAt: () => timer?.at ?? null };
}

describe("inbox pacer", () => {
  it("refreshes every 2 min while focused and every 10 min while not", async () => {
    const { pacer, refreshes, fire } = setup();
    await fire();
    await fire();
    expect(refreshes).toEqual([2 * MINUTE, 4 * MINUTE]);
    pacer.blur();
    await fire();
    expect(refreshes.at(-1)).toBe(14 * MINUTE);
  });

  it("refreshes on focus only when the last refresh is over 30 s old", async () => {
    const { pacer, refreshes, clock, pacing } = setup();
    pacing.lastAttemptAt = 0;
    clock.now = 20_000;
    pacer.focus();
    await settle();
    expect(refreshes).toEqual([]);
    clock.now = 31_000;
    pacer.focus();
    await settle();
    expect(refreshes).toEqual([31_000]);
  });

  it("waits for the service's retry time", () => {
    const { pacer, pacing, timerAt } = setup();
    pacing.lastAttemptAt = 0;
    pacing.retryAt = 7 * MINUTE;
    pacer.blur();
    pacer.focus();
    expect(timerAt()).toBe(7 * MINUTE);
  });

  it("waits again when a refresh by hand moved the due time", async () => {
    const { refreshes, pacing, fire, timerAt } = setup();
    pacing.lastAttemptAt = MINUTE;
    await fire();
    expect(refreshes).toEqual([]);
    expect(timerAt()).toBe(3 * MINUTE);
  });

  it("pauses while the system sleeps", async () => {
    const { pacer, refreshes, timerAt, clock } = setup();
    pacer.suspend();
    expect(timerAt()).toBeNull();
    pacer.focus();
    expect(timerAt()).toBeNull();
    clock.now = 60 * MINUTE;
    pacer.resume();
    await settle();
    expect(refreshes).toEqual([60 * MINUTE]);
    expect(timerAt()).toBe(62 * MINUTE);
  });

  it("keeps the timer when a refresh throws", async () => {
    const { refreshes, fire } = setup({ throws: true });
    await fire();
    await fire();
    expect(refreshes).toEqual([2 * MINUTE, 4 * MINUTE]);
  });

  it("skips the refresh while offline but keeps the timer", async () => {
    const { refreshes, fire, timerAt } = setup({ online: false });
    await fire();
    expect(refreshes).toEqual([]);
    expect(timerAt()).toBe(4 * MINUTE);
  });
});
