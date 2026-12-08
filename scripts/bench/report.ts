// Markdown tables for both benchmarks, for the terminal and the CI job summary.
import { appendFileSync } from "node:fs";

import { compare, LIMIT, median, quantile, verdict, type Verdict } from "./stats.ts";

export const ms = (value: number): string =>
  Number.isNaN(value) ? "n/a" : `${value.toFixed(value < 10 ? 2 : 1)} ms`;

const line = (cells: readonly string[]) => `| ${cells.join(" | ")} |`;

export function table(header: readonly string[], rows: readonly (readonly string[])[]): string {
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}

/** Appends to the GitHub Actions job summary, when there is one. */
export function toSummary(markdown: string): void {
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (file) appendFileSync(file, `${markdown}\n\n`);
}

/** One process's median per case; null where that copy of the package couldn't run the case. */
export type Sample = Record<string, number | null>;

const timesOf = (samples: readonly Sample[], name: string) =>
  samples.map((sample) => sample[name]).filter((time) => typeof time === "number");

const VERDICTS: Record<Verdict, string> = {
  ok: "ok",
  regressed: "**slower**",
  inconclusive: "inconclusive: too noisy, rerun",
};

function compared(name: string, base: number[], head: number[]): [string[], Verdict] {
  if (base.length === 0) return [[name, "n/a", ms(median(head)), "n/a", "new"], "ok"];
  const result = compare(base, head);
  const interval = `${result.ratio.toFixed(3)} (${result.low.toFixed(3)}–${result.high.toFixed(3)})`;
  const outcome = verdict(result);
  return [[name, ms(median(base)), ms(median(head)), interval, VERDICTS[outcome]], outcome];
}

/** The gate's table, and whether any case regressed. */
export function gateReport(
  names: readonly string[],
  samples: { base: readonly Sample[]; head: readonly Sample[] },
): { markdown: string; regressed: boolean } {
  const rows = names.map((name) =>
    compared(name, timesOf(samples.base, name), timesOf(samples.head, name)),
  );
  const header = ["Case", "Base", "Head", "Head/base (95% interval)", "Verdict"];
  const note = `Fails at ${LIMIT}× or slower when the interval excludes 1. Medians of ${samples.head.length} processes per side, run alternately.`;
  return {
    markdown: `${table(
      header,
      rows.map(([row]) => row),
    )}\n\n${note}`,
    regressed: rows.some(([, outcome]) => outcome === "regressed"),
  };
}

/** Head alone: the median and range of each case's per-process medians. */
export function headReport(names: readonly string[], head: readonly Sample[]): string {
  const rows = names.map((name) => {
    const times = timesOf(head, name);
    return [name, ms(median(times)), `${ms(quantile(times, 0))}–${ms(quantile(times, 1))}`];
  });
  return table(["Case", "Median", "Range"], rows);
}

/** One launch of the app benchmark, in ms. Null where the app never showed the result. */
export interface AppRun {
  coldStart: number;
  prOpen: (number | null)[];
  diffRender: number | null;
  switches: (number | null)[];
}

const METRICS: [string, string, (run: AppRun) => (number | null)[]][] = [
  ["Cold start", "< 500 ms", (run) => [run.coldStart]],
  ["Open a cached PR", "< 100 ms", (run) => run.prOpen],
  ["Render a 5,000-line diff", "< 150 ms", (run) => [run.diffRender]],
  ["Switch file", "median ≤ 16.7 ms, p90 ≤ 33.3 ms", (run) => run.switches],
];

const valuesOf = (runs: readonly AppRun[], pick: (run: AppRun) => (number | null)[]) => {
  const all = runs.flatMap(pick);
  const times = all.filter((time) => time !== null);
  return { times, missing: all.length - times.length };
};

const ratioCell = (base: number, head: number) => {
  const ratio = head / base;
  const text = Number.isFinite(ratio) ? `${ratio.toFixed(2)}×` : "n/a";
  return ratio > LIMIT ? `**${text}**` : text;
};

/** The app benchmark's table. With base runs, head/base ratios of the medians; never a verdict. */
export function appReport(runs: { head: readonly AppRun[]; base?: readonly AppRun[] }): string {
  const { base } = runs;
  const rows = METRICS.map(([metric, budget, pick]) => {
    const head = valuesOf(runs.head, pick);
    const samples = `${head.times.length}${head.missing ? ` (${head.missing} missing)` : ""}`;
    const own = [ms(median(head.times)), ms(quantile(head.times, 0.9)), samples];
    if (!base) return [metric, budget, ...own];
    const before = median(valuesOf(base, pick).times);
    return [metric, budget, ms(before), ...own, ratioCell(before, median(head.times))];
  });
  const header = ["Metric", "Budget", "Median", "p90", "Samples"];
  if (base) header.splice(2, 1, "Base median", "Head median");
  return table(base ? [...header, "Head/base"] : header, rows);
}
