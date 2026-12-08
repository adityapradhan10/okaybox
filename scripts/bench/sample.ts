// One sample of the packages/shared benchmark, in a fresh process: each case's median time in ms,
// as JSON, with null for a case this copy of the package can't run.
// usage: node scripts/bench/sample.ts <path to packages/shared/src/index.ts>
import { pathToFileURL } from "node:url";

import { CASES, timeCase, type Shared } from "./cases.ts";

const [index] = process.argv.slice(2);
if (!index) throw new Error("usage: node scripts/bench/sample.ts <packages/shared/src/index.ts>");
const shared = (await import(pathToFileURL(index).href)) as Shared;
const times = Object.fromEntries(CASES.map((bench) => [bench.name, timeCase(bench, shared)]));
process.stdout.write(JSON.stringify(times));
