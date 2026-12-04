import type { Theme } from "@okaybox/contracts";
import { expect, it } from "vitest";

import { createWriteQueue } from "../data/writeQueue.ts";
import { createAppearance } from "./appearance.ts";
import { DEFAULT_LAYOUT, type SettingsStore } from "./settingsFile.ts";

function setup() {
  const state = {
    login: "octo" as string | null,
    applied: [] as Theme[],
    settings: {
      hiddenOrgs: ["acme"],
      keys: {},
      reviewersOff: [] as string[],
      inbox: DEFAULT_LAYOUT,
      theme: "system" as Theme,
    },
  };
  const settings: SettingsStore = {
    read: async () => state.settings,
    write: async (next) => void (state.settings = next),
  };
  const appearance = createAppearance({
    settings,
    inOrder: createWriteQueue(),
    login: () => state.login,
    apply: (theme) => void state.applied.push(theme),
  });
  return { state, appearance };
}

it("saves and applies the theme, leaving other settings alone", async () => {
  const { state, appearance } = setup();
  expect(await appearance.getTheme()).toEqual({ ok: true, value: "system" });
  expect(await appearance.setTheme("light")).toEqual({ ok: true, value: undefined });
  expect(await appearance.getTheme()).toEqual({ ok: true, value: "light" });
  expect(state.applied).toEqual(["light"]);
  expect(state.settings.hiddenOrgs).toEqual(["acme"]);
});

it("applies the saved theme on restore", async () => {
  const { state, appearance } = setup();
  state.settings.theme = "dark";
  await appearance.restore();
  expect(state.applied).toEqual(["dark"]);
});

it("writes nothing once signed out", async () => {
  const { state, appearance } = setup();
  state.login = null;
  expect(await appearance.setTheme("dark")).toMatchObject({ error: { code: "signed_out" } });
  expect(state.settings.theme).toBe("system");
  expect(state.applied).toEqual([]);
});
