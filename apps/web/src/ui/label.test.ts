import { describe, expect, it } from "vitest";

import { contrast, labelColours, SURFACES, themeColours } from "./label.ts";

// GitHub's default label colours, and the hardest cases: white, black, pure yellow and a dark blue.
const COLOURS = [
  "d73a4a",
  "0075ca",
  "cfd3d7",
  "a2eeef",
  "7057ff",
  "008672",
  "e4e669",
  "d876e3",
  "ffffff",
  "000000",
  "ffff00",
  "0e1a5c",
  "fbca04",
  "b60205",
  "0e8a16",
  "1d76db",
];

describe("label colours", () => {
  it("reads at 4.5:1 or more on its own tint in both themes", () => {
    for (const hex of COLOURS) {
      for (const theme of ["light", "dark"] as const) {
        const { text, background } = themeColours(hex, theme);
        expect(contrast(text, background), `${hex} ${theme}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("tints the surface rather than painting the raw colour", () => {
    const { background } = themeColours("ffff00", "dark");
    expect(contrast(background, SURFACES.dark)).toBeLessThan(3);
  });

  it("still shows a pale label's pill on the surface", () => {
    for (const theme of ["light", "dark"] as const) {
      const { background } = themeColours("ffffff", theme);
      expect(contrast(background, SURFACES[theme])).toBeGreaterThanOrEqual(1.1);
    }
  });

  it("keeps a colour that already reads as it is", () => {
    expect(themeColours("0e1a5c", "light").text).toBe("#0e1a5c");
  });

  it("falls back to a neutral grey for a colour it can't read", () => {
    expect(themeColours("nope", "light")).toEqual(themeColours("888890", "light"));
  });

  it("pairs the two themes in light-dark()", () => {
    const { color, backgroundColor } = labelColours("#d73a4a");
    expect(color).toMatch(/^light-dark\(#[0-9a-f]{6}, #[0-9a-f]{6}\)$/);
    expect(backgroundColor).toMatch(/^light-dark\(#[0-9a-f]{6}, #[0-9a-f]{6}\)$/);
  });
});
