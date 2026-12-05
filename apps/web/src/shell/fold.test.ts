import { describe, expect, it } from "vitest";

import { createFold, isFolded } from "./fold.ts";

describe("createFold", () => {
  it("starts unfolded, and folded beside the diff", () => {
    const fold = createFold();
    expect(isFolded(fold.store.get(), false)).toBe(false);
    expect(isFolded(fold.store.get(), true)).toBe(true);
  });

  it("keeps the choice for each layout apart", () => {
    const fold = createFold();
    fold.toggle(true);
    expect(isFolded(fold.store.get(), true)).toBe(false);
    expect(isFolded(fold.store.get(), false)).toBe(false);
    fold.toggle(false);
    expect(isFolded(fold.store.get(), false)).toBe(true);
    expect(isFolded(fold.store.get(), true)).toBe(false);
    fold.toggle(false);
    expect(isFolded(fold.store.get(), false)).toBe(false);
  });
});
