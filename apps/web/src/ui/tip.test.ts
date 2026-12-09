import { describe, expect, it } from "vitest";

import { tip } from "./tip.ts";

describe("tip", () => {
  it("gives the label, the action and the note as attributes", () => {
    expect(tip("Refresh", "inbox.refresh", "Offline")).toEqual({
      "data-tip": "Refresh",
      "data-tip-action": "inbox.refresh",
      "data-tip-note": "Offline",
    });
  });

  it("leaves out what isn't there", () => {
    expect(tip("Refresh")).toEqual({ "data-tip": "Refresh" });
    expect(tip("Refresh", undefined, null)).toEqual({ "data-tip": "Refresh" });
  });

  it("gives nothing without a label", () => {
    expect(tip(undefined, "inbox.refresh")).toEqual({});
    expect(tip("")).toEqual({});
  });
});
