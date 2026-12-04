import type { Theme } from "@okaybox/contracts";
import { expect, it } from "vitest";

import { createWriteQueue } from "../data/writeQueue.ts";
import { createReviewerSwitches } from "./reviewerSwitches.ts";
import { DEFAULT_LAYOUT, type SettingsStore } from "./settingsFile.ts";

const THEME: Theme = "system";

function setup() {
  const state = {
    login: "octo" as string | null,
    settings: {
      hiddenOrgs: ["acme"],
      keys: {},
      reviewersOff: [] as string[],
      inbox: DEFAULT_LAYOUT,
      theme: THEME,
    },
  };
  const settings: SettingsStore = {
    read: async () => state.settings,
    write: async (next) => void (state.settings = next),
  };
  const switches = createReviewerSwitches({
    settings,
    inOrder: createWriteQueue(),
    login: () => state.login,
  });
  return { state, switches };
}

it("turns a reviewer off and on again, leaving other settings alone", async () => {
  const { state, switches } = setup();
  expect(await switches.set("codex", false)).toEqual({ ok: true, value: undefined });
  expect(await switches.set("codex", false)).toEqual({ ok: true, value: undefined });
  expect(await switches.off()).toEqual(["codex"]);
  expect(state.settings.hiddenOrgs).toEqual(["acme"]);
  await switches.set("codex", true);
  expect(await switches.off()).toEqual([]);
});

it("writes nothing once signed out", async () => {
  const { state, switches } = setup();
  state.login = null;
  expect(await switches.set("codex", false)).toMatchObject({ error: { code: "signed_out" } });
  expect(state.settings.reviewersOff).toEqual([]);
});
