// The packages/shared benchmark. With --base, the CI gate: base and head alternate in fresh
// processes on the same machine, and the run fails when head is 10% slower or more.
// See docs/internals/06_performance.md#the-ci-gate.
// usage: node scripts/bench/shared.ts [--base <checkout>] [--rounds <n>]
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { CASES } from "./cases.ts";
import { gateReport, headReport, toSummary, type Sample } from "./report.ts";

const { values } = parseArgs({
  options: { base: { type: "string" }, rounds: { type: "string", default: "15" } },
});
const rounds = Number(values.rounds);
const sampler = fileURLToPath(new URL("sample.ts", import.meta.url));
const indexIn = (checkout: string) => path.join(checkout, "packages/shared/src/index.ts");
const head = indexIn(fileURLToPath(new URL("../..", import.meta.url)));
const base = values.base === undefined ? null : indexIn(path.resolve(values.base));

const sample = (index: string): Sample =>
  JSON.parse(execFileSync(process.execPath, [sampler, index], { encoding: "utf8" })) as Sample;

const samples: { base: Sample[]; head: Sample[] } = { base: [], head: [] };
for (let round = 0; round < rounds; round++) {
  // ABBA order, so neither side always runs first.
  const order = round % 2 === 0 ? (["base", "head"] as const) : (["head", "base"] as const);
  for (const side of order) {
    const index = side === "head" ? head : base;
    if (index) samples[side].push(sample(index));
  }
  process.stderr.write(`round ${round + 1}/${rounds}\n`);
}

const names = CASES.map((bench) => bench.name);
const title = "## packages/shared benchmark";
if (base === null) {
  console.log(`${title}\n\n${headReport(names, samples.head)}`);
} else {
  const { markdown, regressed } = gateReport(names, samples);
  console.log(`${title}\n\n${markdown}`);
  toSummary(`${title}\n\n${markdown}`);
  if (regressed) process.exitCode = 1;
}
