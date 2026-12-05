import { describe, expect, it } from "vitest";

import { place } from "./tooltip.ts";

const window = { width: 800, height: 600 };
const tip = { width: 100, height: 24 };

describe("place", () => {
  it("centres the tooltip under its control", () => {
    expect(place({ left: 300, top: 100, width: 40, height: 30 }, tip, window)).toEqual({
      left: 270,
      top: 136,
    });
  });

  it("goes above a control at the bottom of the window", () => {
    expect(place({ left: 300, top: 560, width: 40, height: 30 }, tip, window)).toEqual({
      left: 270,
      top: 530,
    });
  });

  it("stays inside the window's left and right edges", () => {
    expect(place({ left: 0, top: 10, width: 20, height: 20 }, tip, window).left).toBe(6);
    expect(place({ left: 790, top: 10, width: 10, height: 20 }, tip, window).left).toBe(694);
  });
});
