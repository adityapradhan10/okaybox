import { describe, expect, it } from "vitest";

import { buttonState, cx } from "./button.ts";

describe("buttonState", () => {
  it("is a medium secondary button by default", () => {
    expect(buttonState({})).toEqual({
      attrs: {
        "data-variant": "secondary",
        "data-size": "md",
        "aria-busy": undefined,
        disabled: false,
      },
      lead: undefined,
      iconSize: 16,
    });
  });

  it("shows a spinner in the icon's place and ignores presses while loading", () => {
    const state = buttonState({ icon: "check", loading: true, size: "sm" });
    expect(state.lead).toBe("spinner");
    expect(state.attrs.disabled).toBe(true);
    expect(state.attrs["aria-busy"]).toBe(true);
    expect(state.iconSize).toBe(14);
  });

  it("keeps its icon and the disabled it was given", () => {
    const state = buttonState({ icon: "check", disabled: true, variant: "danger" });
    expect(state.lead).toBe("check");
    expect(state.attrs.disabled).toBe(true);
    expect(state.attrs["data-variant"]).toBe("danger");
  });
});

describe("cx", () => {
  it("joins the class names given", () => {
    expect(cx("a", undefined, false, "b")).toBe("a b");
  });
});
