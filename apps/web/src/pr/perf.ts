// The renderer's measures for the budgets in docs/internals/06_performance.md,
// each from a keypress or click to the frame that shows the result. Read them
// in DevTools or over CDP; scripts/bench/app.ts does.

/**
 * `pr-open`: opening a cached PR. `diff-file`: opening the diff at a file, or moving it to another,
 * once the diff is here. `diff-hunk`: the next or previous hunk.
 */
type Measure = "pr-open" | "diff-file" | "diff-hunk";

const startOf = (name: Measure) => `${name}-start`;

export const mark = (name: Measure): void => {
  performance.clearMarks(startOf(name));
  performance.mark(startOf(name));
};

/** Measures once the next frame has painted. */
export function measure(name: Measure): void {
  const start = startOf(name);
  requestAnimationFrame(() =>
    setTimeout(() => {
      // No mark: the data came from GitHub, or an earlier call already measured this one.
      if (performance.getEntriesByName(start, "mark").length === 0) return;
      performance.measure(name, start);
      performance.clearMarks(start);
    }, 0),
  );
}

const INBOX_PAINTED = "inbox-painted";
const inboxPainted = () => performance.getEntriesByName(INBOX_PAINTED, "mark").length > 0;

/** Marks `inbox-painted` at the frame that first shows the inbox's rows, where cold start ends. */
export function markInboxPainted(): void {
  if (inboxPainted()) return;
  requestAnimationFrame(() =>
    setTimeout(() => {
      if (!inboxPainted()) performance.mark(INBOX_PAINTED);
    }, 0),
  );
}
