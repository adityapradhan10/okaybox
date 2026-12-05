import type { KeyBindings, Result } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { createBindings, readKey, takenBy } from "./bindings.ts";

const refresh = { id: "refresh", title: "Refresh", keys: ["R"] };
const reload = { id: "reload", title: "Reload", keys: ["R"] };
const inbox = { id: "inbox", title: "Inbox", keys: ["g i"] };
const palette = { id: "palette", title: "Palette", keys: ["$mod+k"] };
const signOut = { id: "signOut", title: "Sign out" };
const actions = [reload, refresh, inbox, palette, signOut];

const taken = (action: (typeof actions)[number], binding: string, changed: KeyBindings = {}) =>
  takenBy({ actions, changed, mac: false }, action, binding)?.id;

const read = (key: string, extra = {}) =>
  readKey({
    key,
    code: "",
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    repeat: false,
    ...extra,
  });

function setup(saved: KeyBindings = {}) {
  const answer: Result<void> = { ok: true, value: undefined };
  const state: { saved: KeyBindings; answer: Result<void> } = { saved, answer };
  const bridge = {
    get: async () => ({ ok: true as const, value: state.saved }),
    set: async (changed: KeyBindings) => {
      if (state.answer.ok) state.saved = changed;
      return state.answer;
    },
  };
  return { state, model: createBindings(bridge, false) };
}

describe("takenBy", () => {
  it("names the action that has the key, however it's written", () => {
    expect(taken(signOut, "R")).toBe("reload");
    expect(taken(signOut, "Ctrl+k")).toBe("palette");
    expect(taken(signOut, "x")).toBeUndefined();
    expect(taken(refresh, "R")).toBeUndefined();
  });

  it("refuses the start of a sequence", () => {
    expect(taken(signOut, "g")).toBe("inbox");
  });

  it("goes by the viewer's keys: a freed key is free, a new one is taken", () => {
    expect(taken(signOut, "Ctrl+k", { palette: null })).toBeUndefined();
    expect(taken(signOut, "x", { palette: "x" })).toBe("palette");
  });

  it("lets actions that share a default share any key, and nothing else", () => {
    expect(taken(refresh, "x", { reload: "x" })).toBeUndefined();
    // Putting the default back, after another action took it.
    expect(taken(palette, "$mod+k", { palette: null, signOut: "Ctrl+k" })).toBe("signOut");
  });
});

describe("readKey", () => {
  it.each([
    ["x", {}, { kind: "key", binding: "x" }],
    ["k", { ctrlKey: true, shiftKey: true }, { kind: "key", binding: "Ctrl+K" }],
    ["Enter", { ctrlKey: true }, { kind: "key", binding: "Ctrl+Enter" }],
    ["Shift", { shiftKey: true }, { kind: "wait" }],
    ["Enter", { repeat: true }, { kind: "wait" }],
    ["Escape", {}, { kind: "cancel" }],
    ["Tab", { shiftKey: true }, { kind: "leave" }],
    ["Tab", { repeat: true }, { kind: "leave" }],
    ["Enter", {}, { kind: "unusable" }],
    [" ", {}, { kind: "unusable" }],
    ["Dead", { altKey: true }, { kind: "unusable" }],
  ])("%s %o → %o", (key, extra, expected) => {
    expect(read(key, extra)).toEqual(expected);
  });
});

describe("createBindings", () => {
  it("loads saved bindings, dropping what isn't one", async () => {
    const { model } = setup({ refresh: "x", inbox: null, palette: "Hyper+k" });
    await model.load();
    expect(model.store.get().changed).toEqual({ refresh: "x", inbox: null });
  });

  it("applies before it's saved, and keeps both of two quick changes", async () => {
    const { state, model } = setup();
    const saving = [model.change(refresh, "x"), model.change(inbox, null)];
    expect(model.store.get().changed).toEqual({ refresh: "x", inbox: null });
    await Promise.all(saving);
    expect(state.saved).toEqual({ refresh: "x", inbox: null });
  });

  it("stores nothing for a key that is the default", async () => {
    const { state, model } = setup();
    await model.change(palette, "x");
    await model.change(palette, "Ctrl+k");
    await model.change(signOut, "y");
    await model.change(signOut, null);
    expect(state.saved).toEqual({});
  });

  it("resets one, or all", async () => {
    const { state, model } = setup({ refresh: "x", inbox: null, palette: "y" });
    await model.load();
    await model.reset("refresh");
    expect(state.saved).toEqual({ inbox: null, palette: "y" });
    await model.resetAll();
    expect(state.saved).toEqual({});
  });

  it("keeps an unsaved change working, and says it wasn't saved", async () => {
    const { state, model } = setup();
    state.answer = { ok: false, error: { code: "internal", message: "disk full" } };
    await model.change(refresh, "x");
    expect(model.store.get()).toEqual({ changed: { refresh: "x" }, error: "disk full" });
    state.answer = { ok: true, value: undefined };
    await model.change(inbox, null);
    expect(model.store.get().error).toBeNull();
    expect(state.saved).toEqual({ refresh: "x", inbox: null });
  });
});
