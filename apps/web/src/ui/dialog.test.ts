import { describe, expect, it, vi } from "vitest";

import { onDialogChange } from "./dialog.ts";

const change = (reason: string) => ({ reason, cancel: vi.fn(), allowPropagation: vi.fn() });

describe("onDialogChange", () => {
  it("leaves Esc to the key registry: stays open and lets the key through", () => {
    const close = vi.fn();
    const esc = change("escape-key");
    onDialogChange(false, esc, close);
    expect(esc.cancel).toHaveBeenCalled();
    expect(esc.allowPropagation).toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
  });

  it("closes on the scrim or a close button", () => {
    const close = vi.fn();
    onDialogChange(false, change("outside-press"), close);
    onDialogChange(false, change("close-press"), close);
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("does nothing when asked to open", () => {
    const close = vi.fn();
    onDialogChange(true, change("trigger-press"), close);
    expect(close).not.toHaveBeenCalled();
  });
});
