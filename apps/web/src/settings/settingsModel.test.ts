import type { Result } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { createSettingsModel } from "./settingsModel.ts";

const setup = (result: Result<void> = { ok: true, value: undefined }) =>
  createSettingsModel(async () => result);

describe("createSettingsModel", () => {
  it("opens on the last section, or the one asked for, and closes", () => {
    const model = setup();
    model.open();
    expect(model.store.get()).toMatchObject({ open: true, section: "appearance" });
    model.open("github");
    model.close();
    model.open();
    expect(model.store.get()).toMatchObject({ open: true, section: "github" });
  });

  it("doesn't notify when closing what's already closed", () => {
    const model = setup();
    let calls = 0;
    model.store.subscribe(() => (calls += 1));
    model.close();
    expect(calls).toBe(0);
  });

  it("steps through sections, stopping at the ends", () => {
    const model = setup();
    model.step(-1);
    expect(model.store.get().section).toBe("appearance");
    model.step(1);
    expect(model.store.get().section).toBe("github");
    model.open("about");
    model.step(1);
    expect(model.store.get().section).toBe("about");
  });
});

describe("clearing local data", () => {
  it("asks on Privacy and data, and leaving takes the question back", () => {
    const model = setup();
    for (const leave of [model.cancelClear, model.close, () => model.open("about")]) {
      model.askToClear();
      expect(model.store.get()).toMatchObject({ open: true, section: "privacy" });
      expect(model.isAsking()).toBe(true);
      leave();
      expect(model.isAsking()).toBe(false);
    }
  });

  it("can't be taken back or started twice once it's running", async () => {
    let calls = 0;
    const model = createSettingsModel(async () => {
      calls += 1;
      return { ok: true, value: undefined };
    });
    model.askToClear();
    const running = Promise.all([model.clear(), model.clear()]);
    model.cancelClear();
    expect(model.store.get().clear).toEqual({ busy: true, error: null });
    await running;
    expect(calls).toBe(1);
    expect(model.store.get().clear).toBeNull();
  });

  it("says why it failed", async () => {
    const model = setup({ ok: false, error: { code: "internal", message: "disk error" } });
    model.askToClear();
    await model.clear();
    expect(model.store.get().clear).toEqual({ busy: false, error: "disk error" });
  });
});
