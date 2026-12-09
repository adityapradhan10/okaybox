import { describe, expect, it } from "vitest";

import { colourOf } from "./tag.ts";

describe("colourOf", () => {
  it("gives a name the same colour every time", () => {
    expect(colourOf("acme/api")).toBe(colourOf("acme/api"));
  });

  it("stays within the eight colours", () => {
    const names = ["a", "web", "api", "docs", "infra", "mobile", "acme/api", ""];
    for (const name of names) expect(colourOf(name)).toBeGreaterThanOrEqual(1);
    for (const name of names) expect(colourOf(name)).toBeLessThanOrEqual(8);
  });

  it("spreads different names over the colours", () => {
    const names = ["web", "api", "docs", "infra", "mobile", "cli", "site", "app"];
    expect(new Set(names.map(colourOf)).size).toBeGreaterThan(3);
  });
});
