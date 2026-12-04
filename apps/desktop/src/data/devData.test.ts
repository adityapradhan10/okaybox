import { describe, expect, it } from "vitest";

import { devUserData } from "./devData.ts";

describe("devUserData", () => {
  it("keeps the first dev run in okaybox-dev", () => {
    expect(devUserData("/c/okaybox", undefined)).toBe("/c/okaybox-dev");
    expect(devUserData("/c/okaybox", "1")).toBe("/c/okaybox-dev");
  });

  it("gives a second run its own folder", () => {
    expect(devUserData("/c/okaybox", "2")).toBe("/c/okaybox-dev-2");
  });

  it("ignores a value that isn't a run number", () => {
    expect(devUserData("/c/okaybox", "../x")).toBe("/c/okaybox-dev");
    expect(devUserData("/c/okaybox", "2.5")).toBe("/c/okaybox-dev");
  });
});
