import { describe, expect, it } from "vitest";

import { ARROW_STEP, stepped } from "./radio.ts";

describe("stepped", () => {
  it("moves forward and back, wrapping at both ends", () => {
    expect(stepped(3, 0, 1)).toBe(1);
    expect(stepped(3, 2, 1)).toBe(0);
    expect(stepped(3, 0, -1)).toBe(2);
  });

  it("moves forward on right and down, back on left and up", () => {
    expect([ARROW_STEP.ArrowRight, ARROW_STEP.ArrowDown]).toEqual([1, 1]);
    expect([ARROW_STEP.ArrowLeft, ARROW_STEP.ArrowUp]).toEqual([-1, -1]);
  });
});
