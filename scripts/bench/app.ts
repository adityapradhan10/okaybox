// The app benchmark: launches the built app on fixture data and times cold start, opening a cached
// PR, the first diff render and switching files, with the renderer's own measures. Reported, never
// gated. See docs/internals/06_performance.md#the-app-run.
// usage: node scripts/bench/app.ts [--base <checkout>] [--launches <n>] [--switches <n>] [--no-sandbox]
// On Linux, run it under `xvfb-run -a`. Run `pnpm build` in each checkout first.
import { cp, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import type * as AppData from "./appData.ts";
import { writeStubGh } from "./appData.ts";
import { evaluate, type Cdp } from "./cdp.ts";
import { checkoutAt, launch, type Checkout, type LaunchOptions } from "./launch.ts";
import { appReport, toSummary, type AppRun } from "./report.ts";

// Rows, not folder headers; the label changed once, so this matches a base from before too.
const INBOX_ROW = 'nav[aria-label^="Pull requests"] button:not([data-repo])';
const FILE_ROW = '[data-part="files"] [data-path] > button[aria-current]';
/** The PR's detail on screen: its tab panel, or on a base from before the tabs, its files. */
const PR_SHOWN = `[role="tabpanel"], ${FILE_ROW}`;
/** The Files tab, on a checkout that has tabs; a base without them shows its files on one page. */
const FILES_TAB = '[data-tab="files"]';
/** Idle time between presses, so each one starts from a quiet frame clock, as a person's would. */
const GAP = 250;
const OPENS = 10;

const q = JSON.stringify;
const page$ = {
  markAt: (name: string) =>
    `(() => { const m = performance.getEntriesByName(${q(name)}, "mark")[0]; return m ? performance.timeOrigin + m.startTime : null; })()`,
  measures: (name: string) =>
    `performance.getEntriesByName(${q(name)}, "measure").map((e) => e.duration)`,
  count: (selector: string) => `document.querySelectorAll(${q(selector)}).length`,
  click: (selector: string, index: number) =>
    `document.querySelectorAll(${q(selector)})[${index}].click()`,
  // Sent from the page, as a click is: see the trusted-keys trap in the performance doc.
  key: (key: string, code: string) =>
    `document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: ${q(key)}, code: ${q(code)}, bubbles: true, cancelable: true }))`,
};

/** Polls `expression` in the page until it isn't null. */
async function waitFor<T>(page: Cdp, expression: string, what: string): Promise<T> {
  for (let tries = 0; tries < 1000; tries++) {
    const value = await evaluate<T | null>(page, expression);
    if (value !== null) return value;
    await sleep(10);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

/** Runs `action`, then returns the next `name` measure, or null if the app never took one. */
async function timed(page: Cdp, name: string, action: string): Promise<number | null> {
  const before = (await evaluate<number[]>(page, page$.measures(name))).length;
  await evaluate(page, action);
  const next = `(${page$.measures(name)})[${before}] ?? null`;
  const time = await waitFor<number>(page, next, name).catch(() => null);
  await sleep(GAP);
  return time;
}

async function repeat<T>(times: number, step: (i: number) => Promise<T>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < times; i++) out.push(await step(i));
  return out;
}

async function session(app: Awaited<ReturnType<typeof launch>>, switches: number): Promise<AppRun> {
  const { page } = app;
  const painted = await waitFor<number>(page, page$.markAt("inbox-painted"), "the inbox");
  const coldStart = Math.max(painted, await app.readyToShow) - app.spawnedAt;
  // The first open of each PR reads it from disk. Later ones come from the renderer's cache, which
  // is what `pr-open` times.
  for (const row of [1, 0]) {
    await evaluate(page, page$.click(INBOX_ROW, row));
    await sleep(1000);
    await waitFor(page, `${page$.count(PR_SHOWN)} || null`, "the PR");
  }
  // On the Overview, the tab a PR opens on.
  const prOpen = await repeat(OPENS, (i) =>
    timed(page, "pr-open", page$.click(INBOX_ROW, (i + 1) % 2)),
  );
  if (await evaluate<number>(page, page$.count(FILES_TAB))) {
    await evaluate(page, page$.click(FILES_TAB, 0));
  }
  await waitFor(page, `${page$.count(FILE_ROW)} || null`, "the PR's files");
  // Offline, the diff isn't prefetched: that waits for GitHub's head check. The first open loads
  // it from main's cache; the second has the patch text in hand, where the budget starts.
  await evaluate(page, page$.click(FILE_ROW, 0));
  await sleep(1500);
  await evaluate(page, page$.key("Escape", "Escape"));
  await sleep(GAP);
  const diffRender = await timed(page, "diff-file", page$.click(FILE_ROW, 0));
  const switchTimes = await repeat(switches, () =>
    timed(page, "diff-file", page$.key("n", "KeyN")),
  );
  return { coldStart, prOpen, diffRender, switches: switchTimes };
}

/** A fresh copy of the checkout's warmed userData per launch. Null when the launch failed. */
async function measure(checkout: Checkout, options: LaunchOptions, switches: number) {
  const userData = `${options.userData}-run`;
  await cp(options.userData, userData, { recursive: true });
  // A launch that fails, at start or later, costs its own samples, not the whole run.
  try {
    const app = await launch(checkout, { ...options, userData });
    try {
      return await session(app, switches);
    } finally {
      await app.stop();
    }
  } catch (error) {
    process.stderr.write(`${checkout.name}: ${String(error)}\n`);
    return null;
  } finally {
    await rm(userData, { recursive: true, force: true });
  }
}

/**
 * Writes the checkout's userData with that checkout's own fixtures, since the shape of the data it
 * reads can change between them, and launches it once. False when it never painted the inbox.
 */
async function warmUp(checkout: Checkout, options: LaunchOptions): Promise<boolean> {
  const fixtures = path.join(checkout.root, "scripts/bench/appData.ts");
  const { writeAppData } = (await import(fixtures)) as typeof AppData;
  await writeAppData(options.userData);
  try {
    const app = await launch(checkout, options);
    await waitFor(app.page, page$.markAt("inbox-painted"), "the inbox").finally(app.stop);
    return true;
  } catch (error) {
    process.stderr.write(`${checkout.name} left out: ${String(error)}\n`);
    return false;
  }
}

const { values } = parseArgs({
  options: {
    base: { type: "string" },
    launches: { type: "string", default: "10" },
    switches: { type: "string", default: "30" },
    "no-sandbox": { type: "boolean", default: false },
  },
});
const launches = Number(values.launches);
// The fixture PR has 50 files, so `n` can move 49 times.
const switches = Math.min(Number(values.switches), 49);
const checkouts = [checkoutAt("head", fileURLToPath(new URL("../..", import.meta.url)))];
if (values.base) checkouts.unshift(checkoutAt("base", path.resolve(values.base)));

const scratch = await mkdtemp(path.join(os.tmpdir(), "okaybox-bench-"));
const runs: { head: AppRun[]; base?: AppRun[] } = {
  head: [],
  ...(values.base ? { base: [] } : {}),
};
try {
  const bin = path.join(scratch, "bin");
  await writeStubGh(bin);
  const optionsOf = (checkout: Checkout) => ({
    userData: path.join(scratch, checkout.name),
    bin,
    noSandbox: values["no-sandbox"],
  });
  // One untimed launch each warms Chromium's caches in the userData: cold start is a second launch.
  // A base from before these marks existed can't be measured; head still is.
  const ready: Checkout[] = [];
  for (const checkout of checkouts) {
    if (await warmUp(checkout, optionsOf(checkout))) ready.push(checkout);
    else delete runs[checkout.name];
  }
  for (let i = 0; i < launches; i++) {
    // Alternating which side goes first, so neither always runs on a fresher machine.
    const order = i % 2 === 0 ? ready : ready.toReversed();
    for (const checkout of order) {
      const run = await measure(checkout, optionsOf(checkout), switches);
      runs[checkout.name]?.push(...(run ? [run] : []));
    }
    process.stderr.write(`launch ${i + 1}/${launches}\n`);
  }
} finally {
  await rm(scratch, { recursive: true, force: true });
}

const markdown = `## App benchmark (reported, not gated)\n\n${appReport(runs)}\n\nPer side: ${launches} launches, each with ${OPENS} PR opens and ${switches} file switches.`;
console.log(markdown);
toSummary(markdown);
