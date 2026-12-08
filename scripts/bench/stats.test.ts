// The gate's statistics: the verdict must fail real regressions and only those.
import { describe, expect, it } from "vitest";

import { compare, median, quantile, verdict } from "./stats.ts";

describe("quantile", () => {
  it("interpolates between sorted values", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(quantile([10, 20, 30, 40, 50], 0.9)).toBe(46);
    expect(quantile([5, 1], 0)).toBe(1);
    expect(quantile([5, 1], 1)).toBe(5);
  });

  it("is NaN with nothing to measure", () => {
    expect(median([])).toBeNaN();
  });
});

const steady = (center: number) => [0.98, 0.99, 1, 1.01, 1.02, 1, 0.99].map((x) => x * center);

describe("compare", () => {
  it("finds no change between the same samples", () => {
    const result = compare(steady(10), steady(10));
    expect(result.ratio).toBe(1);
    expect(result.low).toBeLessThanOrEqual(1);
    expect(result.high).toBeGreaterThanOrEqual(1);
    expect(verdict(result)).toBe("ok");
  });

  it("fails a steady 15% slowdown", () => {
    const result = compare(steady(10), steady(11.5));
    expect(result.ratio).toBeCloseTo(1.15);
    expect(verdict(result)).toBe("regressed");
  });

  it("passes a steady 5% slowdown", () => {
    expect(verdict(compare(steady(10), steady(10.5)))).toBe("ok");
  });

  it("is the same every time for the same samples", () => {
    expect(compare([1, 2, 3], [2, 3, 4])).toEqual(compare([1, 2, 3], [2, 3, 4]));
  });
});

describe("verdict", () => {
  it("fails at 10% slower only when the interval excludes no change", () => {
    expect(verdict({ ratio: 1.1, low: 1.01, high: 1.15 })).toBe("regressed");
    expect(verdict({ ratio: 1.1, low: 1, high: 1.15 })).toBe("ok");
    expect(verdict({ ratio: 1.09, low: 1.05, high: 1.12 })).toBe("ok");
  });

  it("calls a wide interval inconclusive instead of failing", () => {
    expect(verdict({ ratio: 1.12, low: 0.95, high: 1.3 })).toBe("inconclusive");
  });

  it("fails a wide interval that is 10% slower even at its low end", () => {
    expect(verdict({ ratio: 1.6, low: 1.2, high: 1.9 })).toBe("regressed");
  });
});
