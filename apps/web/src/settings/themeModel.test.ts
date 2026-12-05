import type { Result, Theme } from "@okaybox/contracts";
import { expect, it } from "vitest";

import { createThemeModel } from "./themeModel.ts";

const ok = <T>(value: T): Result<T> => ({ ok: true, value });

function setup(saved: Theme, setResult: Result<void> = ok(undefined)) {
  const sent: Theme[] = [];
  const model = createThemeModel({
    getTheme: async () => ok(saved),
    setTheme: async (theme) => {
      sent.push(theme);
      return setResult;
    },
  });
  return { model, sent };
}

it("starts on system and loads the saved theme", async () => {
  const { model } = setup("dark");
  expect(model.store.get()).toEqual({ theme: "system", error: null });
  await model.load();
  expect(model.store.get().theme).toBe("dark");
});

it("picks a theme at once and saves it", async () => {
  const { model, sent } = setup("system");
  const saving = model.set("light");
  expect(model.store.get().theme).toBe("light");
  await saving;
  expect(sent).toEqual(["light"]);
  expect(model.store.get()).toEqual({ theme: "light", error: null });
});

it("goes back and says why when main can't save it", async () => {
  const failed: Result<void> = { ok: false, error: { code: "signed_out", message: "Sign in." } };
  const { model } = setup("system", failed);
  await model.set("dark");
  expect(model.store.get()).toEqual({ theme: "system", error: "Sign in." });
});
