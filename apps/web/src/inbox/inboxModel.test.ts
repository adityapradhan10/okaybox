import type { DesktopBridge, Inbox, Result } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { createInboxModel } from "./inboxModel.ts";

const empty: Inbox = {
  items: [],
  orgs: [],
  refreshedAt: null,
  refreshing: false,
  problem: null,
  layout: { showOwn: true, collapsed: [], only: null },
};
const fresh: Inbox = { ...empty, refreshedAt: 5 };

function fakeBridge(refresh: Result<void> = { ok: true, value: undefined }, pushed = fresh) {
  let push: ((inbox: Inbox) => void) | undefined;
  const bridge: DesktopBridge["inbox"] = {
    get: async () => ({ ok: true, value: empty }),
    refresh: async () => {
      push?.(pushed);
      return refresh;
    },
    setOrgHidden: async () => ({ ok: true, value: fresh }),
    setLayout: async (change) => ({
      ok: true,
      value: { ...fresh, layout: { ...fresh.layout, ...change } },
    }),
    onChange: (listener) => {
      push = listener;
      return () => {};
    },
  };
  return { bridge, push: (inbox: Inbox) => push?.(inbox) };
}

describe("createInboxModel", () => {
  it("shows main's inbox, then the refreshed one", async () => {
    const model = createInboxModel(fakeBridge().bridge);
    model.start();
    await model.load();
    expect(model.store.get()).toEqual({ inbox: fresh, refreshing: false, error: null });
  });

  it("leaves GitHub failures to the inbox's own problem", async () => {
    const problem = { kind: "rate_limited" as const, message: "Try later", retryAt: 9 };
    const model = createInboxModel(
      fakeBridge(
        { ok: false, error: { code: "rate_limited", message: "Try later" } },
        {
          ...fresh,
          problem,
        },
      ).bridge,
    );
    model.start();
    await model.load();
    expect(model.store.get()).toEqual({
      inbox: { ...fresh, problem },
      refreshing: false,
      error: null,
    });
  });

  it("shows other failures as an error", async () => {
    const model = createInboxModel(
      fakeBridge({ ok: false, error: { code: "internal", message: "boom" } }).bridge,
    );
    await model.refresh();
    expect(model.store.get().error).toBe("boom");
  });

  it("starts over for a new viewer", async () => {
    const model = createInboxModel(fakeBridge().bridge);
    model.start();
    await model.load();
    const loading = model.load();
    expect(model.store.get().inbox).toBeNull();
    await loading;
  });

  it("marks a refresh as running, ours or main's", async () => {
    const { bridge, push } = fakeBridge();
    const model = createInboxModel(bridge);
    model.start();
    const refreshing = model.refresh();
    expect(model.store.get().refreshing).toBe(true);
    await refreshing;
    push({ ...fresh, refreshing: true });
    expect(model.store.get().refreshing).toBe(true);
    push(fresh);
    expect(model.store.get().refreshing).toBe(false);
  });

  it("shows the inbox main returns after hiding an org", async () => {
    const model = createInboxModel(fakeBridge().bridge);
    await model.setOrgHidden("acme", true);
    expect(model.store.get()).toMatchObject({ inbox: fresh, error: null });
  });

  it("shows why hiding an org failed", async () => {
    const { bridge } = fakeBridge();
    bridge.setOrgHidden = async () => ({
      ok: false,
      error: { code: "internal", message: "disk full" },
    });
    const model = createInboxModel(bridge);
    await model.setOrgHidden("acme", true);
    expect(model.store.get().error).toBe("disk full");
  });

  it("shows a new layout at once, and main's again if it can't be saved", async () => {
    const { bridge } = fakeBridge();
    let answer: ((result: Result<Inbox>) => void) | undefined;
    bridge.setLayout = () => new Promise((resolve) => (answer = resolve));
    const model = createInboxModel(bridge);
    model.start();
    await model.load();
    const saving = model.toggleFolder("acme/web");
    expect(model.store.get().inbox?.layout.collapsed).toEqual(["acme/web"]);
    answer?.({ ok: false, error: { code: "internal", message: "disk full" } });
    await saving;
    expect(model.store.get().inbox?.layout.collapsed).toEqual([]);
    expect(model.store.get().error).toBe("disk full");
  });
});
