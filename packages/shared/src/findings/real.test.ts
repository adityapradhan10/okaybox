// Real reviewer output: Claude Code and Codex, each run twice on public PRs, with the pairs
// that raise the same problem labelled by hand. Every other pair in a PR is a different problem.
import { describe, expect, it } from "vitest";

import { hiddenBy } from "./discard.ts";
import findings from "./fixtures/real-runs.json" with { type: "json" };
import { candidate, lineGap, type Finding } from "./similarity.ts";

interface Labelled extends Finding {
  id: string;
}

const all = findings as Labelled[];
const byId = new Map(all.map((f) => [f.id, f]));
const get = (id: string) => {
  const f = byId.get(id);
  if (!f) throw new Error(`No finding ${id}`);
  return f;
};

/** Same problem, raised on overlapping or nearby lines of the same file. */
const SAME_NEARBY = [
  ["astrocsrf/s1-claude-0", "astrocsrf/s2-claude-0"],
  ["caddy/s1-claude-0", "caddy/s2-claude-3"],
  ["caddy/s1-claude-1", "caddy/s2-claude-0"],
  ["caddy/s1-claude-3", "caddy/s2-codex-0"],
  ["caddy/s1-codex-0", "caddy/s2-claude-1"],
];

/** Same problem, anchored far away in the same file. */
const SAME_FAR = [
  ["caddy/s1-claude-3", "caddy/s1-codex-0"],
  ["caddy/s1-claude-3", "caddy/s2-claude-1"],
  ["caddy/s1-codex-0", "caddy/s2-codex-0"],
  ["caddy/s2-claude-1", "caddy/s2-codex-0"],
  ["caddy/s1-claude-4", "caddy/s2-claude-2"],
];

/** Same problem, in another file. */
const SAME_OTHER_FILE = [["vitest/s1-claude-2", "vitest/s2-claude-1"]];

const SAME_ELSEWHERE = [...SAME_FAR, ...SAME_OTHER_FILE];

const key = (a: string, b: string) => [a, b].toSorted().join(" ");
const same = new Set([...SAME_NEARBY, ...SAME_ELSEWHERE].map(([a = "", b = ""]) => key(a, b)));
const pr = (f: Labelled) => f.id.split("/")[0];

/** Every pair of different problems in one PR on the same file within the line window. */
const differentNearby = all.flatMap((a, i) =>
  all
    .slice(i + 1)
    .filter((b) => pr(a) === pr(b) && a.path === b.path && !same.has(key(a.id, b.id)))
    .filter((b) => lineGap(a, b) <= 6)
    .map((b) => [a, b] as const),
);

/** Every pair of different problems in one PR on the same file, further apart than the window. */
const differentFar = all.flatMap((a, i) =>
  all
    .slice(i + 1)
    .filter((b) => pr(a) === pr(b) && a.path === b.path && !same.has(key(a.id, b.id)))
    .filter((b) => lineGap(a, b) > 6)
    .map((b) => [a, b] as const),
);

/** A discard of `a`, pointing at other code than `b`: no anchor in common. */
const hidesElsewhere = (a: Finding, b: Finding) =>
  hiddenBy(b, ["mine"], [{ ...a, anchors: ["theirs"] }]) !== undefined;

/** A discard of `a`, sharing an anchor with `b`: they point at the same code. */
const hidesOnSameCode = (a: Finding, b: Finding) =>
  hiddenBy(b, ["shared"], [{ ...a, anchors: ["shared"] }]) !== undefined;

describe("real reviewer output", () => {
  it("has a label for findings that exist", () => {
    for (const [a = "", b = ""] of [...SAME_NEARBY, ...SAME_ELSEWHERE]) {
      expect([get(a).id, get(b).id]).toEqual([a, b]);
    }
    expect(differentNearby).toHaveLength(14);
    expect(differentFar).toHaveLength(33);
  });

  it("matches the same problem on nearby lines", () => {
    for (const [a = "", b = ""] of SAME_NEARBY) {
      expect(candidate(get(a), get(b)), key(a, b)).not.toBeNull();
    }
  });

  it("keeps different problems on nearby lines apart", () => {
    for (const [a, b] of differentNearby) {
      expect(candidate(a, b), key(a.id, b.id)).toBeNull();
    }
  });

  it("hides the same problem on the same code after a discard", () => {
    for (const [a = "", b = ""] of SAME_NEARBY) {
      expect(hidesOnSameCode(get(a), get(b)), key(a, b)).toBe(true);
    }
  });

  it("shows a different problem on the same code after a discard", () => {
    for (const [a, b] of differentNearby.filter(([x, y]) => lineGap(x, y) === 0)) {
      expect(hidesOnSameCode(a, b), key(a.id, b.id)).toBe(false);
    }
  });

  it("hides the same problem anchored far away in the same file after a discard", () => {
    // Most pairs score 0.71 to 0.80; the two lowest are hidden through another wording of the draft.
    const hiddenPairs = SAME_FAR.filter(([a = "", b = ""]) => hidesElsewhere(get(a), get(b)));
    expect(hiddenPairs.length).toBeGreaterThanOrEqual(3);
    expect(hidesElsewhere(get("caddy/s1-claude-4"), get("caddy/s2-claude-2"))).toBe(true);
  });

  it("shows a different problem elsewhere in the file after a discard", () => {
    for (const [a, b] of differentFar) {
      expect(hidesElsewhere(a, b), key(a.id, b.id)).toBe(false);
    }
  });

  it("never hides across files, even with very close words", () => {
    for (const [a = "", b = ""] of SAME_OTHER_FILE) {
      expect(hidesElsewhere(get(a), get(b)), key(a, b)).toBe(false);
    }
  });

  it("doesn't group the same problem anchored elsewhere (known error)", () => {
    for (const [a = "", b = ""] of SAME_ELSEWHERE) {
      expect(candidate(get(a), get(b)), key(a, b)).toBeNull();
    }
  });
});
