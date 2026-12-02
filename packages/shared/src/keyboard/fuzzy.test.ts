import { describe, expect, it } from "vitest";

import { fuzzyScore, rank } from "./fuzzy.ts";

describe("fuzzyScore", () => {
  it("matches letters in order, ignoring case, spaces and accents", () => {
    expect(fuzzyScore("rfi", "Refresh the inbox")).not.toBeNull();
    expect(fuzzyScore("ref inb", "Refresh the inbox")).not.toBeNull();
    expect(fuzzyScore("cafe", "Café settings")).not.toBeNull();
    expect(fuzzyScore("CAFÉ", "cafe")).not.toBeNull();
  });

  it("refuses letters out of order or missing", () => {
    expect(fuzzyScore("zq", "Refresh the inbox")).toBeNull();
    expect(fuzzyScore("xoi", "Inbox")).toBeNull();
  });

  it("gives an empty query 0", () => {
    expect(fuzzyScore("", "Anything")).toBe(0);
    expect(fuzzyScore("  ", "Anything")).toBe(0);
  });

  it("scores word starts and adjacent letters higher", () => {
    const wordStarts = fuzzyScore("si", "Sign in") ?? 0;
    const scattered = fuzzyScore("si", "Raise it") ?? 0;
    expect(wordStarts).toBeGreaterThan(scattered);
    expect(fuzzyScore("ref", "Refresh") ?? 0).toBeGreaterThan(fuzzyScore("ref", "Rate fees") ?? 0);
  });
});

describe("rank", () => {
  const titles = ["Show key bindings", "Sign out", "Refresh the inbox", "Command palette"];

  it("keeps the original order for an empty query", () => {
    expect(rank(titles, "", (t) => t)).toEqual(titles);
  });

  it("drops non-matches and puts the best match first", () => {
    expect(rank(titles, "sb", (t) => t)).toEqual(["Show key bindings", "Refresh the inbox"]);
    expect(rank(titles, "inbox", (t) => t)).toEqual(["Refresh the inbox"]);
  });
});
