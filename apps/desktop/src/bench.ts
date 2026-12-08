// Hooks for the scripted benchmark run (scripts/bench/app.ts). Both are off unless it sets them.
// See docs/internals/06_performance.md.

/** OKAYBOX_PERF=1: main's own marks, as epoch ms on stdout, so they line up with the renderer's. */
export function benchMark(name: string): void {
  if (process.env.OKAYBOX_PERF !== "1") return;
  process.stdout.write(`okaybox-perf ${name} ${performance.timeOrigin + performance.now()}\n`);
}

/**
 * OKAYBOX_OFFLINE=1: no GitHub call ever answers, so the app shows only what it kept on disk, as it
 * does at launch before GitHub answers. Nothing leaves the machine.
 */
export function offlineForBench(): void {
  if (process.env.OKAYBOX_OFFLINE !== "1") return;
  globalThis.fetch = () => new Promise<never>(() => undefined);
}
