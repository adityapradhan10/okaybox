import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { DEFAULT_LAYOUT, isKeyBindings, isLayoutChange, settingsFile } from "./settingsFile.ts";

let dir = "";
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "okaybox-settings-"));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe("settingsFile", () => {
  it("round-trips settings, readable only by the user", async () => {
    const file = path.join(dir, "settings.json");
    const settings = {
      hiddenOrgs: ["acme"],
      keys: { "inbox.refresh": "x", "pr.next": null },
      reviewersOff: ["codex"],
      inbox: { showOwn: false, collapsed: ["acme/web"], only: "acme/api" },
      theme: "light" as const,
    };
    await settingsFile(file).write(settings);
    expect(await settingsFile(file).read()).toEqual(settings);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
  });

  it.each([
    ["missing", null],
    ["not JSON", "{"],
    ["null", "null"],
    ["the wrong shape", JSON.stringify({ hiddenOrgs: "acme", keys: ["x"] })],
  ])("falls back to defaults when the file is %s", async (_case, text) => {
    const file = path.join(dir, "settings.json");
    if (text !== null) await writeFile(file, text);
    expect(await settingsFile(file).read()).toEqual({
      hiddenOrgs: [],
      keys: {},
      reviewersOff: [],
      inbox: DEFAULT_LAYOUT,
      theme: "system",
    });
  });

  it("drops entries that aren't org logins, key bindings, reviewer ids or a theme", async () => {
    const file = path.join(dir, "settings.json");
    const keys = { a: "x", b: null, c: 3, d: "" };
    const text = {
      hiddenOrgs: ["acme", 3, null],
      keys,
      reviewersOff: ["codex", {}],
      theme: "pink",
    };
    await writeFile(file, JSON.stringify(text));
    const settings = {
      hiddenOrgs: ["acme"],
      keys: { a: "x", b: null },
      reviewersOff: ["codex"],
      inbox: DEFAULT_LAYOUT,
      theme: "system",
    };
    expect(await settingsFile(file).read()).toEqual(settings);
  });
});

describe("isKeyBindings", () => {
  it.each([
    [{}, true],
    [{ a: "x", b: null }, true],
    [null, false],
    [["x"], false],
    [{ a: 1 }, false],
    [{ a: "x".repeat(65) }, false],
  ])("%o → %s", (value, expected) => {
    expect(isKeyBindings(value)).toBe(expected);
  });
});

describe("isLayoutChange", () => {
  it.each([
    [{}, true],
    [{ showOwn: false }, true],
    [{ collapsed: ["acme/web", "a.b/c-d_e"], only: null }, true],
    [{ only: "acme/web" }, true],
    [null, false],
    [{ showOwn: "no" }, false],
    [{ collapsed: "acme/web" }, false],
    [{ collapsed: ["acme"] }, false],
    [{ only: "../x/y" }, false],
    [{ only: `acme/${"w".repeat(200)}` }, false],
    [{ other: true }, false],
  ])("%o → %s", (value, expected) => {
    expect(isLayoutChange(value)).toBe(expected);
  });

  it("reads a layout leniently, keeping what's valid", async () => {
    const file = path.join(dir, "settings.json");
    const inbox = { showOwn: "yes", collapsed: ["acme/web", 3, "bad"], only: 7 };
    await writeFile(file, JSON.stringify({ inbox }));
    expect((await settingsFile(file).read()).inbox).toEqual({
      showOwn: true,
      collapsed: ["acme/web"],
      only: null,
    });
  });
});
