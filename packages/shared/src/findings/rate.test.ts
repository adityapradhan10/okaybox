import { describe, expect, it } from "vitest";

import { discardRate, RATE_MIN, RATE_WINDOW, type Decided } from "./rate.ts";

const draft = (status: string, decidedAt: number | undefined, reviewers = ["a"]): Decided => ({
  status,
  ...(decidedAt === undefined ? {} : { decidedAt }),
  sources: reviewers.map((reviewer) => ({ reviewer })),
});

/** `count` drafts by reviewer "a", decided at 1, 2, …, every `every`th one discarded. */
const decided = (count: number, every = 0) =>
  Array.from({ length: count }, (_, i) =>
    draft(every > 0 && i % every === 0 ? "discarded" : "approved", i + 1),
  );

describe("discardRate", () => {
  it("says nothing below the minimum number of decisions", () => {
    expect(discardRate(decided(RATE_MIN - 1, 1), "a")).toBeNull();
    expect(discardRate(decided(RATE_MIN, 1), "a")).toEqual({
      discarded: RATE_MIN,
      decided: RATE_MIN,
    });
  });

  it("counts only the latest decisions", () => {
    // The oldest 10 are all discarded, the latest 50 never.
    const old = Array.from({ length: 10 }, (_, i) => draft("discarded", i + 1));
    const recent = Array.from({ length: RATE_WINDOW }, (_, i) => draft("posted", 100 + i));
    expect(discardRate([...recent, ...old], "a")).toEqual({ discarded: 0, decided: RATE_WINDOW });
  });

  it("leaves out pending, hidden and outdated drafts, the viewer's own, and other reviewers' drafts", () => {
    const drafts = [
      ...decided(RATE_MIN, 2),
      draft("pending", undefined),
      draft("hidden", undefined),
      draft("discarded", undefined),
      { ...draft("discarded", 99), outdatedOn: "c1" },
      // The viewer's own comment, which the reviewer raised too.
      { ...draft("discarded", 99), own: true },
      draft("discarded", 99, ["b"]),
    ];
    expect(discardRate(drafts, "a")).toEqual({ discarded: 5, decided: RATE_MIN });
  });

  it("counts a draft both reviewers raised for each", () => {
    const drafts = Array.from({ length: RATE_MIN }, (_, i) => draft("discarded", i, ["a", "b"]));
    expect(discardRate(drafts, "a")).toEqual({ discarded: RATE_MIN, decided: RATE_MIN });
    expect(discardRate(drafts, "b")).toEqual({ discarded: RATE_MIN, decided: RATE_MIN });
  });
});
