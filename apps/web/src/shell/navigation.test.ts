import type { DesktopBridge, PullRequestRef } from "@okaybox/contracts";
import { describe, expect, it, vi } from "vitest";

import { createPullRequestModel, keyOf } from "../pr/prModel.ts";
import { createSettingsModel } from "../settings/settingsModel.ts";
import { canGo, createNavigation, type Place } from "./navigation.ts";

const a: PullRequestRef = { owner: "acme", repo: "web", number: 1 };
const b: PullRequestRef = { owner: "acme", repo: "web", number: 2 };

const name = (place: Place): string => {
  if (place.kind === "pr") return keyOf(place.ref);
  return place.kind === "settings" ? `settings:${place.section}` : "overview";
};

function setup() {
  // A PR that never loads is enough: only which PR is open matters here.
  const get = vi.fn(() => new Promise<never>(() => undefined));
  const pr = createPullRequestModel({ get } as unknown as DesktopBridge["pullRequest"]);
  const settings = createSettingsModel(async () => ({ ok: true, value: undefined }));
  const navigation = createNavigation({ pr, settings });
  const where = (): string => {
    if (settings.store.get().open) return `settings:${settings.store.get().section}`;
    const open = pr.store.get().open;
    return open ? keyOf(open) : "overview";
  };
  const places = () => navigation.store.get().places.map(name);
  return { pr, settings, navigation, where, places, get };
}

describe("createNavigation", () => {
  it("records each move to another place, once", () => {
    const { pr, settings, places } = setup();
    void pr.open(a);
    void pr.open(a);
    settings.open("github");
    settings.open("github");
    settings.step(1);
    expect(places()).toEqual(["overview", "acme/web#1", "settings:github", "settings:reviewers"]);
  });

  it("goes back and forward through them", () => {
    const { pr, settings, navigation, where } = setup();
    void pr.open(a);
    void pr.open(b);
    settings.open("keyboard");
    navigation.go(-1);
    expect(where()).toBe("acme/web#2");
    navigation.go(-1);
    expect(where()).toBe("acme/web#1");
    navigation.go(-1);
    expect(where()).toBe("overview");
    expect(canGo(navigation.store.get(), -1)).toBe(false);
    navigation.go(-1);
    expect(where()).toBe("overview");
    navigation.go(1);
    navigation.go(1);
    navigation.go(1);
    expect(where()).toBe("settings:keyboard");
    expect(canGo(navigation.store.get(), 1)).toBe(false);
  });

  it("drops the places ahead when the viewer goes somewhere new", () => {
    const { pr, navigation, places } = setup();
    void pr.open(a);
    void pr.open(b);
    navigation.go(-1);
    pr.close();
    expect(places()).toEqual(["overview", "acme/web#1", "overview"]);
    expect(canGo(navigation.store.get(), 1)).toBe(false);
  });

  it("leaves Settings for the PR behind it without opening that PR again", () => {
    const { pr, settings, navigation, where, places, get } = setup();
    void pr.open(a);
    settings.open();
    navigation.go(-1);
    expect(where()).toBe("acme/web#1");
    expect(get).toHaveBeenCalledTimes(1);
    expect(places()).toEqual(["overview", "acme/web#1", "settings:appearance"]);
  });

  it("opens the earlier PR before closing Settings, so nothing between is recorded", () => {
    const { pr, settings, navigation, where, places } = setup();
    void pr.open(a);
    void pr.open(b);
    settings.open();
    navigation.go(-1);
    navigation.go(-1);
    expect(where()).toBe("acme/web#1");
    navigation.go(1);
    navigation.go(1);
    expect(where()).toBe("settings:appearance");
    expect(places()).toEqual(["overview", "acme/web#1", "acme/web#2", "settings:appearance"]);
  });

  it("goes back to the overview from Settings over a PR", () => {
    const { pr, settings, navigation, where } = setup();
    settings.open();
    void pr.open(a);
    navigation.go(-1);
    expect(where()).toBe("overview");
  });

  it("keeps the last hundred places", () => {
    const { pr, navigation } = setup();
    for (let n = 1; n <= 120; n++) void pr.open({ ...a, number: n });
    const { places, at } = navigation.store.get();
    expect(places).toHaveLength(100);
    expect(at).toBe(99);
  });

  it("forgets every place but the current one at reset", () => {
    const { pr, navigation, places } = setup();
    void pr.open(a);
    void pr.open(b);
    navigation.reset();
    expect(places()).toEqual(["acme/web#2"]);
  });
});
