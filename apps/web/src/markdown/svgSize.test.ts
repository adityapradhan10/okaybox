import { describe, expect, it } from "vitest";

import { atNaturalSize } from "./svgSize.ts";

describe("atNaturalSize", () => {
  it("sizes the SVG from its viewBox and drops Mermaid's max-width", () => {
    const svg =
      '<svg id="d" width="100%" style="max-width: 812.5px;" viewBox="-8 -8 812.5 220.2"><g width="5"></g></svg>';
    expect(atNaturalSize(svg)).toBe(
      '<svg width="813" height="221" id="d" style="" viewBox="-8 -8 812.5 220.2"><g width="5"></g></svg>',
    );
  });

  it("leaves an SVG without a usable viewBox as it is", () => {
    expect(atNaturalSize('<svg width="100%"></svg>')).toBe('<svg width="100%"></svg>');
    expect(atNaturalSize('<svg viewBox="0 0 0 10"></svg>')).toBe('<svg viewBox="0 0 0 10"></svg>');
    expect(atNaturalSize("not svg")).toBe("not svg");
  });
});
