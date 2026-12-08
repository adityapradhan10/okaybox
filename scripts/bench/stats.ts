// The statistics behind both benchmarks: medians and quantiles, and the CI gate's verdict on
// head against base. See docs/internals/06_performance.md#the-ci-gate.
import { random } from "./fixtures.ts";

export function quantile(values: readonly number[], p: number): number {
  const sorted = values.toSorted((a, b) => a - b);
  const at = (sorted.length - 1) * p;
  const low = sorted[Math.floor(at)] ?? Number.NaN;
  const high = sorted[Math.ceil(at)] ?? Number.NaN;
  return low + (high - low) * (at - Math.floor(at));
}

export const median = (values: readonly number[]): number => quantile(values, 0.5);

export interface Ratio {
  /** median(head) / median(base): above 1 is slower. */
  ratio: number;
  /** The bootstrap 95% interval of the ratio. */
  low: number;
  high: number;
}

const resample = (rand: () => number, values: readonly number[]) =>
  values.map(() => values[Math.floor(rand() * values.length)] ?? Number.NaN);

/** head/base with a seeded bootstrap 95% interval, from each side's per-process medians. */
export function compare(base: readonly number[], head: readonly number[]): Ratio {
  const rand = random(1);
  const ratios = Array.from(
    { length: 2000 },
    () => median(resample(rand, head)) / median(resample(rand, base)),
  );
  return {
    ratio: median(head) / median(base),
    low: quantile(ratios, 0.025),
    high: quantile(ratios, 0.975),
  };
}

/** Slower by this much fails the gate. */
export const LIMIT = 1.1;

export type Verdict = "ok" | "regressed" | "inconclusive";

/**
 * Regressed: at least 10% slower and the interval excludes no change, or even the interval's low
 * end is 10% slower. Inconclusive: the interval is wider than ±10%, so the runner was too noisy to
 * tell; rerun the job.
 */
export function verdict({ ratio, low, high }: Ratio): Verdict {
  if (low >= LIMIT) return "regressed";
  if (high - low > 0.2) return "inconclusive";
  return ratio >= LIMIT && low > 1 ? "regressed" : "ok";
}
