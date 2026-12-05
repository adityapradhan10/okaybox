import { describe, expect, it } from "vitest";

import { createOverlay } from "./overlay.ts";

const button = { name: "button" };
const input = { name: "input" };

describe("overlay", () => {
  it("opens and closes on toggle, remembering what had focus", () => {
    const overlay = createOverlay(() => button);
    overlay.toggle("palette");
    expect(overlay.store.get()).toEqual({ kind: "palette", from: button });
    expect(overlay.isOpen()).toBe(true);
    overlay.toggle("palette");
    expect(overlay.isOpen()).toBe(false);
  });

  it("keeps the first focus when one overlay replaces another", () => {
    let focused = button;
    const overlay = createOverlay(() => focused);
    overlay.toggle("keys");
    focused = input;
    overlay.toggle("palette");
    expect(overlay.store.get()).toEqual({ kind: "palette", from: button });
    overlay.close();
    expect(overlay.store.get()).toBeNull();
  });
});
