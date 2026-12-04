import { expect, it } from "vitest";

import { createWriteQueue } from "../data/writeQueue.ts";
import { createKeyBindings } from "./keyBindings.ts";
import { DEFAULT_LAYOUT, type SettingsStore } from "./settingsFile.ts";

interface State {
  login: string | null;
  settings: Awaited<ReturnType<SettingsStore["read"]>>;
}

function setup() {
  const state: State = {
    login: "octo",
    settings: {
      hiddenOrgs: ["acme"],
      keys: {},
      reviewersOff: [],
      inbox: DEFAULT_LAYOUT,
      theme: "system",
    },
  };
  const settings: SettingsStore = {
    read: async () => state.settings,
    write: async (next) => void (state.settings = next),
  };
  const inOrder = createWriteQueue();
  const service = createKeyBindings({ settings, inOrder, login: () => state.login });
  return { state, service, inOrder };
}

it("saves and returns the changed keys, leaving other settings alone", async () => {
  const { state, service } = setup();
  expect(await service.set({ "inbox.refresh": "x" })).toEqual({ ok: true, value: undefined });
  expect(state.settings).toEqual({
    hiddenOrgs: ["acme"],
    keys: { "inbox.refresh": "x" },
    reviewersOff: [],
    inbox: DEFAULT_LAYOUT,
    theme: "system",
  });
  expect(await service.get()).toEqual({ ok: true, value: { "inbox.refresh": "x" } });
});

it("keeps working after a failed write in the same queue", async () => {
  const { service, inOrder } = setup();
  await expect(inOrder(() => Promise.reject(new Error("disk full")))).rejects.toThrow("disk full");
  expect(await service.set({})).toMatchObject({ ok: true });
});

it("writes nothing once signed out", async () => {
  const { state, service } = setup();
  state.login = null;
  expect(await service.set({ a: "x" })).toMatchObject({ error: { code: "signed_out" } });
  expect(state.settings.keys).toEqual({});
});
