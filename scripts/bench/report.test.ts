// The benchmark tables: what the terminal and the CI job summary show.
import { describe, expect, it } from "vitest";

import { appReport, gateReport, headReport, ms, table, type AppRun } from "./report.ts";

describe("ms", () => {
  it("keeps two decimals under 10 ms and one above", () => {
    expect(ms(4.567)).toBe("4.57 ms");
    expect(ms(123.45)).toBe("123.5 ms");
    expect(ms(Number.NaN)).toBe("n/a");
  });
});

it("writes a Markdown table", () => {
  expect(table(["a", "b"], [["1", "2"]])).toBe("| a | b |\n| --- | --- |\n| 1 | 2 |");
});

const sides = (base: number[], head: number[]) => ({
  base: base.map((time) => ({ parse: time })),
  head: head.map((time) => ({ parse: time })),
});

describe("gateReport", () => {
  it("passes the same times", () => {
    const report = gateReport(["parse"], sides([10, 10, 10.1], [10, 10.1, 10]));
    expect(report.regressed).toBe(false);
    expect(report.markdown).toContain("| parse | 10.0 ms | 10.0 ms | 1.000");
  });

  it("fails a steady 20% slowdown", () => {
    const report = gateReport(["parse"], sides([10, 10, 10.1], [12, 12.1, 12]));
    expect(report.regressed).toBe(true);
    expect(report.markdown).toContain("**slower**");
  });

  it("reports a case base can't run as new, without failing", () => {
    const report = gateReport(["parse"], {
      base: [{ parse: null }],
      head: [{ parse: 3 }],
    });
    expect(report.regressed).toBe(false);
    expect(report.markdown).toContain("| parse | n/a | 3.00 ms | n/a | new |");
  });
});

it("reports head alone with its range", () => {
  expect(headReport(["parse"], [{ parse: 2 }, { parse: 4 }, { parse: 3 }])).toContain(
    "| parse | 3.00 ms | 2.00 ms–4.00 ms |",
  );
});

const run = (scale: number): AppRun => ({
  coldStart: 300 * scale,
  prOpen: [5 * scale, null],
  diffRender: 25 * scale,
  switches: [16 * scale, 18 * scale],
});

describe("appReport", () => {
  it("counts samples the app never measured", () => {
    const report = appReport({ head: [run(1)] });
    expect(report).toContain("| Cold start | < 500 ms | 300.0 ms | 300.0 ms | 1 |");
    expect(report).toContain("| Open a cached PR | < 100 ms | 5.00 ms | 5.00 ms | 1 (1 missing) |");
  });

  it("shows head against base, in bold past 10% slower", () => {
    const report = appReport({ base: [run(1)], head: [run(1.2)] });
    expect(report).toContain(
      "| Metric | Budget | Base median | Head median | p90 | Samples | Head/base |",
    );
    expect(report).toContain("| 300.0 ms | 360.0 ms | 360.0 ms | 1 | **1.20×** |");
  });

  it("has no ratio without base numbers", () => {
    expect(appReport({ base: [], head: [run(1)] })).toContain("| n/a |");
  });
});
