// Fuzzy scoring for the command palette: the query's letters must appear in the
// text in order. Matches at word starts and runs of adjacent letters score higher.

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const isWordStart = (text: string, i: number) =>
  i === 0 || !/[\p{L}\p{N}]/u.test(text[i - 1] ?? "");

/** Higher is better; null when the text doesn't match. An empty query matches everything with 0. */
export function fuzzyScore(query: string, text: string): number | null {
  const q = fold(query).replace(/\s+/g, "");
  const t = fold(text);
  let score = 0;
  let from = 0;
  let last = -2;
  for (const char of q) {
    const at = t.indexOf(char, from);
    if (at < 0) return null;
    score += 1 + (at === last + 1 ? 2 : 0) + (isWordStart(t, at) ? 3 : 0);
    last = at;
    from = at + 1;
  }
  return score;
}

/** The items that match, best first; ties keep their original order. */
export function rank<T>(items: readonly T[], query: string, text: (item: T) => string): T[] {
  return items
    .map((item, i) => ({ item, i, score: fuzzyScore(query, text(item)) }))
    .filter((entry): entry is { item: T; i: number; score: number } => entry.score !== null)
    .toSorted((a, b) => b.score - a.score || a.i - b.i)
    .map((entry) => entry.item);
}
