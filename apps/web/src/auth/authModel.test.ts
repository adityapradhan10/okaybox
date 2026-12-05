import type { AuthState, DesktopBridge, Result } from "@okaybox/contracts";
import { describe, expect, it } from "vitest";

import { createAuthModel } from "./authModel.ts";

const signedOut: AuthState = { status: "signed-out", ghLogins: ["octo"] };
const signedIn: AuthState = {
  status: "signed-in",
  source: "gh-cli",
  login: "octo",
  avatarUrl: "a",
};

function fakeBridge(
  answers: Partial<
    Record<"getState" | "useGhCli" | "startDeviceFlow" | "signOut", Result<AuthState>>
  >,
) {
  let push: ((state: AuthState) => void) | undefined;
  const calls: string[] = [];
  const answer = (name: "getState" | "useGhCli" | "startDeviceFlow" | "signOut") => async () => {
    calls.push(name);
    return answers[name] ?? { ok: true, value: signedOut };
  };
  const bridge: DesktopBridge["auth"] = {
    getState: answer("getState"),
    startDeviceFlow: answer("startDeviceFlow"),
    useGhCli: answer("useGhCli"),
    signOut: answer("signOut"),
    onChange: (listener) => {
      push = listener;
      return () => {};
    },
  };
  return { bridge, calls, push: (state: AuthState) => push?.(state) };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("createAuthModel", () => {
  it("loads the state from main on start", async () => {
    const { bridge } = fakeBridge({});
    const model = createAuthModel(bridge);
    expect(model.store.get().auth).toBeNull();
    model.start();
    expect(model.store.get().busy).toBe(true);
    await settle();
    expect(model.store.get()).toEqual({ auth: signedOut, busy: false, error: null });
  });

  it("applies states main pushes", async () => {
    const fake = fakeBridge({});
    const model = createAuthModel(fake.bridge);
    model.start();
    await settle();
    fake.push(signedIn);
    expect(model.store.get().auth).toEqual(signedIn);
  });

  it("signs in and out through the bridge", async () => {
    const fake = fakeBridge({ useGhCli: { ok: true, value: signedIn } });
    const model = createAuthModel(fake.bridge);
    await model.continueAs("octo");
    expect(model.store.get().auth).toEqual(signedIn);
    await model.signOut();
    await model.startDeviceFlow();
    await model.checkAgain();
    expect(fake.calls).toEqual(["useGhCli", "signOut", "startDeviceFlow", "getState"]);
  });

  it("keeps the last state and shows the error when a call fails", async () => {
    const fake = fakeBridge({
      useGhCli: { ok: false, error: { code: "github_error", message: "offline" } },
    });
    const model = createAuthModel(fake.bridge);
    await model.checkAgain();
    await model.continueAs("octo");
    expect(model.store.get()).toEqual({ auth: signedOut, busy: false, error: "offline" });
  });

  it("notifies subscribers until they unsubscribe", async () => {
    const model = createAuthModel(fakeBridge({}).bridge);
    let seen = 0;
    const unsubscribe = model.store.subscribe(() => (seen += 1));
    await model.checkAgain();
    unsubscribe();
    await model.checkAgain();
    expect(seen).toBe(2);
  });
});
