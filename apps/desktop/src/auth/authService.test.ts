import type { AuthState } from "@okaybox/contracts";
import type {
  DeviceCode,
  DeviceCodeResult,
  PollResult,
  ViewerResult,
} from "@okaybox/source-control-github";
import { describe, expect, it } from "vitest";

import type { RememberedAccount } from "./accountFile.ts";
import { createAuthService } from "./authService.ts";

const code: DeviceCode = {
  deviceCode: "dev-1",
  userCode: "ABCD-1234",
  verificationUri: "https://github.com/login/device",
  expiresIn: 900,
  interval: 5,
};

interface Fake {
  logins: string[];
  ghOutdated?: string;
  ghTokens: Record<string, string>;
  viewer: (token: string) => ViewerResult | Promise<ViewerResult>;
  saved: RememberedAccount | null;
  emitted: AuthState[];
  reads: number;
  deviceCode: DeviceCodeResult;
  poll: (isCancelled: () => boolean) => Promise<PollResult>;
  presented: DeviceCode[];
  stored: string | null;
  /** A token is stored but the keyring can't decrypt it right now. */
  locked: boolean;
  canStore: boolean;
  /** Replaces the token write, to make it slow or fail. */
  writeToken?: (token: string | null) => Promise<void>;
}

const octo = (avatarUrl = "https://avatars/octo"): ViewerResult => ({
  ok: true,
  viewer: { login: "octo", avatarUrl },
});

/** A promise the test resolves later. */
function later<T>() {
  let resolve: ((value: T) => void) | undefined;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve: (value: T) => resolve?.(value) };
}

function setup(overrides: Partial<Fake> = {}) {
  const fake: Fake = {
    logins: ["octo", "other"],
    ghTokens: { octo: "tok-octo", other: "tok-other" },
    viewer: () => octo(),
    saved: null,
    emitted: [],
    reads: 0,
    deviceCode: { ok: true, code },
    poll: async () => ({ ok: true, token: "tok-device" }),
    presented: [],
    stored: null,
    locked: false,
    canStore: true,
    ...overrides,
  };
  const service = createAuthService({
    ghLogins: async () =>
      fake.ghOutdated ? { logins: [], outdated: fake.ghOutdated } : { logins: fake.logins },
    ghToken: async (login) => fake.ghTokens[login] ?? null,
    fetchViewer: async (token) => fake.viewer(token),
    account: {
      read: async () => {
        fake.reads += 1;
        return fake.saved;
      },
      write: async (account) => {
        fake.saved = account;
      },
    },
    device: {
      requestCode: async () => fake.deviceCode,
      poll: (_code, isCancelled) => fake.poll(isCancelled),
      present: (c) => fake.presented.push(c),
      tokens: {
        canStore: async () => fake.canStore,
        read: async () => {
          if (fake.locked) return { status: "locked" };
          return fake.stored === null
            ? { status: "missing" }
            : { status: "found", token: fake.stored };
        },
        write: async (token) => {
          await fake.writeToken?.(token);
          if (token === null || fake.canStore) fake.stored = token;
        },
      },
    },
    now: () => 1_000,
    emit: (state) => fake.emitted.push(state),
  });
  return { fake, service };
}

const ghAccount: RememberedAccount = {
  source: "gh-cli",
  login: "octo",
  avatarUrl: "https://avatars/octo",
};
const deviceAccount: RememberedAccount = { ...ghAccount, source: "device-flow" };
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const reasonOf = (state: AuthState | undefined) =>
  state?.status === "signed-out" ? state.reason : undefined;

describe("first launch", () => {
  it("offers the gh accounts", async () => {
    const { service } = setup();
    expect(await service.getState()).toEqual({
      ok: true,
      value: { status: "signed-out", ghLogins: ["octo", "other"] },
    });
  });

  it("says when gh is too old to read its accounts", async () => {
    const { service } = setup({ ghOutdated: "2.45.0" });
    expect(await service.getState()).toEqual({
      ok: true,
      value: { status: "signed-out", ghLogins: [], ghOutdated: "2.45.0" },
    });
  });
});

describe("useGhCli", () => {
  it("signs in, remembers the login but not the token, and holds the token in memory", async () => {
    const { fake, service } = setup();
    const result = await service.useGhCli("octo");
    const signedIn = {
      status: "signed-in",
      source: "gh-cli",
      login: "octo",
      avatarUrl: "https://avatars/octo",
    };
    expect(result).toEqual({ ok: true, value: signedIn });
    expect(fake.saved).toEqual(ghAccount);
    expect(JSON.stringify(fake.saved)).not.toContain("tok-");
    expect(service.token()).toBe("tok-octo");
    expect(fake.emitted).toEqual([signedIn]);
  });

  it("deletes a stored device-flow token: one source at a time", async () => {
    const { fake, service } = setup({ stored: "tok-device" });
    await service.useGhCli("octo");
    expect(fake.stored).toBeNull();
  });

  it("refuses a login gh isn't signed in as", async () => {
    const { service } = setup();
    const result = await service.useGhCli("stranger");
    expect(result).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(service.token()).toBeNull();
  });

  it("says so when gh lost the token since the screen was shown", async () => {
    const { service } = setup({ ghTokens: {} });
    const result = await service.useGhCli("octo");
    expect(result.ok && reasonOf(result.value)).toBe("@octo is no longer signed in to gh.");
  });

  it("says so when GitHub rejects the token", async () => {
    const { service } = setup({
      viewer: () => ({ ok: false, unauthorized: true, message: "401" }),
    });
    const result = await service.useGhCli("octo");
    expect(result.ok && reasonOf(result.value)).toContain("gh auth login");
  });

  it("returns an error when GitHub can't be reached", async () => {
    const { service } = setup({
      viewer: () => ({ ok: false, unauthorized: false, message: "offline" }),
    });
    const result = await service.useGhCli("octo");
    expect(result).toEqual({ ok: false, error: { code: "github_error", message: "offline" } });
    expect(service.token()).toBeNull();
  });
});

describe("startDeviceFlow", () => {
  it("shows the code, copies it and opens the browser, then signs in once approved", async () => {
    const approval = later<PollResult>();
    const { fake, service } = setup({ poll: () => approval.promise });
    const result = await service.startDeviceFlow();
    const pending = {
      status: "pending",
      userCode: "ABCD-1234",
      verificationUri: "https://github.com/login/device",
      expiresAt: 901_000,
    };
    expect(result).toEqual({ ok: true, value: pending });
    expect(fake.presented).toEqual([code]);
    expect(await service.getState()).toEqual({ ok: true, value: pending });

    approval.resolve({ ok: true, token: "tok-device" });
    await flush();
    expect(fake.emitted.at(-1)).toEqual({
      status: "signed-in",
      source: "device-flow",
      login: "octo",
      avatarUrl: "https://avatars/octo",
    });
    expect(fake.stored).toBe("tok-device");
    expect(fake.saved).toEqual(deviceAccount);
    expect(service.token()).toBe("tok-device");
  });

  it("keeps the token for this session only when there is no keyring", async () => {
    const { fake, service } = setup({ canStore: false });
    await service.startDeviceFlow();
    await flush();
    expect(fake.emitted.at(-1)).toMatchObject({ status: "signed-in", sessionOnly: true });
    expect(fake.stored).toBeNull();
    expect(fake.saved).toBeNull();
    expect(service.token()).toBe("tok-device");
  });

  it("returns an error when GitHub won't give a code", async () => {
    const { fake, service } = setup({ deviceCode: { ok: false, message: "offline" } });
    expect(await service.startDeviceFlow()).toEqual({
      ok: false,
      error: { code: "github_error", message: "offline" },
    });
    expect(fake.presented).toEqual([]);
  });

  it("returns to sign-in with the reason when the code expires or is denied", async () => {
    const { fake, service } = setup({
      poll: async () => ({ ok: false, reason: "expired", message: "The code expired." }),
    });
    await service.startDeviceFlow();
    await flush();
    expect(reasonOf(fake.emitted.at(-1))).toBe("The code expired.");
    expect(service.token()).toBeNull();
  });

  it("returns to sign-in when GitHub can't confirm the new token", async () => {
    const { fake, service } = setup({
      viewer: () => ({ ok: false, unauthorized: false, message: "offline" }),
    });
    await service.startDeviceFlow();
    await flush();
    expect(reasonOf(fake.emitted.at(-1))).toBe("offline");
    expect(fake.stored).toBeNull();
  });

  it("can be cancelled, quietly, and a late approval is ignored", async () => {
    const approval = later<PollResult>();
    let cancelled: (() => boolean) | undefined;
    const { fake, service } = setup({
      poll: (isCancelled) => {
        cancelled = isCancelled;
        return approval.promise;
      },
    });
    await service.startDeviceFlow();
    const result = await service.signOut();
    expect(result).toEqual({
      ok: true,
      value: { status: "signed-out", ghLogins: ["octo", "other"] },
    });
    expect(cancelled?.()).toBe(true);
    approval.resolve({ ok: true, token: "tok-device" });
    await flush();
    expect(fake.emitted.at(-1)).toMatchObject({ status: "signed-out" });
    expect(service.token()).toBeNull();
  });

  it("keeps the sign-in for this session when saving the token fails", async () => {
    const { fake, service } = setup({
      writeToken: async (token) => {
        if (token !== null) throw new Error("User denied keychain access");
      },
    });
    await service.startDeviceFlow();
    await flush();
    expect(fake.emitted.at(-1)).toMatchObject({ status: "signed-in", sessionOnly: true });
    expect(fake.stored).toBeNull();
    expect(fake.saved).toBeNull();
    expect(service.token()).toBe("tok-device");
  });

  it("stays signed out when cancelled while the token is being saved", async () => {
    const saving = later<void>();
    const { fake, service } = setup({
      writeToken: (token) => (token === null ? Promise.resolve() : saving.promise),
    });
    await service.startDeviceFlow();
    await flush();
    const cancelled = service.signOut();
    saving.resolve();
    await cancelled;
    await flush();
    expect(fake.emitted.map((state) => state.status)).toEqual(["pending", "signed-out"]);
    expect(fake.stored).toBeNull();
    expect(fake.saved).toBeNull();
    expect(service.token()).toBeNull();
  });

  it("returns to sign-in with a reason if finishing throws", async () => {
    const { fake, service } = setup({
      viewer: () => {
        throw new Error("boom");
      },
    });
    await service.startDeviceFlow();
    await flush();
    expect(reasonOf(fake.emitted.at(-1))).toBe("Couldn't finish signing in: boom");
  });

  it("ignores a GitHub answer that arrives after a cancel", async () => {
    const viewer = later<ViewerResult>();
    const { fake, service } = setup({ viewer: () => viewer.promise });
    await service.startDeviceFlow();
    await flush();
    await service.signOut();
    viewer.resolve(octo());
    await flush();
    expect(fake.emitted.at(-1)).toMatchObject({ status: "signed-out" });
    expect(fake.stored).toBeNull();
  });
});

describe("signOut", () => {
  it("forgets a gh login and token without a message", async () => {
    const { fake, service } = setup();
    await service.useGhCli("octo");
    const result = await service.signOut();
    expect(result.ok && reasonOf(result.value)).toBeUndefined();
    expect(fake.saved).toBeNull();
    expect(service.token()).toBeNull();
  });

  it("deletes a stored device-flow token", async () => {
    const { fake, service } = setup();
    await service.startDeviceFlow();
    await flush();
    const result = await service.signOut();
    expect(result.ok && reasonOf(result.value)).toBeUndefined();
    expect(fake.stored).toBeNull();
    expect(fake.saved).toBeNull();
  });

  it("clears the reason after the next sign-in", async () => {
    const { service } = setup();
    await service.signOut();
    await service.useGhCli("other");
    expect(await service.getState()).toMatchObject({ ok: true, value: { status: "signed-in" } });
  });
});

describe("next launch", () => {
  it("signs back in as the remembered gh login without waiting for GitHub", async () => {
    const { service } = setup({ saved: ghAccount, viewer: () => new Promise(() => {}) });
    expect(await service.getState()).toMatchObject({
      ok: true,
      value: { status: "signed-in", source: "gh-cli", login: "octo" },
    });
    expect(service.token()).toBe("tok-octo");
  });

  it("keeps a saved sign-in it can't unlock now, and says so", async () => {
    const { fake, service } = setup({ saved: deviceAccount, stored: "tok-device", locked: true });
    const result = await service.getState();
    expect(result.ok && reasonOf(result.value)).toBe(
      "okaybox couldn't unlock its saved sign-in for @octo. Unlock your system keyring and reopen okaybox, or sign in again.",
    );
    expect(fake.saved).toEqual(deviceAccount);
    expect(fake.stored).toBe("tok-device");
    expect(service.token()).toBeNull();
  });

  it("signs back in with the stored device-flow token", async () => {
    const { service } = setup({ saved: deviceAccount, stored: "tok-device" });
    expect(await service.getState()).toMatchObject({
      ok: true,
      value: { status: "signed-in", source: "device-flow" },
    });
    expect(service.token()).toBe("tok-device");
  });

  it("keeps the remembered avatar when GitHub confirms it", async () => {
    const { fake, service } = setup({ saved: ghAccount });
    await service.getState();
    await flush();
    expect(fake.emitted).toEqual([]);
  });

  it.each([
    ["gh no longer has the login", ghAccount, "@octo is no longer signed in to gh."],
    [
      "the stored token is gone",
      deviceAccount,
      "okaybox's saved sign-in for @octo is gone. Sign in again.",
    ],
  ])("returns to sign-in with the reason when %s", async (_case, saved, reason) => {
    const { fake, service } = setup({ saved, ghTokens: {} });
    const result = await service.getState();
    expect(result.ok && reasonOf(result.value)).toBe(reason);
    expect(fake.saved).toBeNull();
  });

  it.each([
    ["gh", ghAccount, "gh auth login"],
    ["device-flow", deviceAccount, "okaybox's sign-in"],
  ])(
    "signs out with the reason when GitHub rejects a restored %s token",
    async (_c, saved, says) => {
      const { fake, service } = setup({
        saved,
        stored: "tok-device",
        viewer: () => ({ ok: false, unauthorized: true, message: "401" }),
      });
      await service.getState();
      await flush();
      expect(reasonOf(fake.emitted.at(-1))).toContain(says);
      expect(service.token()).toBeNull();
      expect(fake.saved).toBeNull();
      expect(fake.stored).toBeNull();
    },
  );

  it("stays signed in when GitHub can't be reached", async () => {
    const { fake, service } = setup({
      saved: ghAccount,
      viewer: () => ({ ok: false, unauthorized: false, message: "offline" }),
    });
    await service.getState();
    await flush();
    expect(fake.emitted).toEqual([]);
    expect(service.token()).toBe("tok-octo");
  });

  it("updates a changed avatar", async () => {
    const { fake, service } = setup({
      saved: ghAccount,
      viewer: () => octo("https://avatars/new"),
    });
    await service.getState();
    await flush();
    expect(fake.emitted).toMatchObject([{ status: "signed-in", avatarUrl: "https://avatars/new" }]);
    expect(fake.saved?.avatarUrl).toBe("https://avatars/new");
  });

  it("ignores a late GitHub answer after the viewer signed out and back in", async () => {
    const first = later<ViewerResult>();
    let calls = 0;
    const { fake, service } = setup({
      saved: ghAccount,
      viewer: () => (calls++ === 0 ? first.promise : octo()),
    });
    await service.getState();
    await service.signOut();
    await service.useGhCli("octo");
    fake.emitted.length = 0;
    first.resolve({ ok: false, unauthorized: true, message: "401" });
    await flush();
    expect(fake.emitted).toEqual([]);
    expect(service.token()).toBe("tok-octo");
  });

  it("restores once, however many times the renderer asks", async () => {
    const { fake, service } = setup({ saved: ghAccount });
    await Promise.all([service.getState(), service.getState(), service.useGhCli("octo")]);
    expect(fake.reads).toBe(1);
  });
});

describe("rejectToken", () => {
  it("signs out with the reason when a GitHub call is rejected", async () => {
    const { fake, service } = setup();
    await service.useGhCli("octo");
    expect(service.login()).toBe("octo");
    expect(service.source()).toBe("gh-cli");
    await service.rejectToken();
    expect(reasonOf(fake.emitted.at(-1))).toContain("gh auth login");
    expect(service.login()).toBeNull();
    expect(service.source()).toBeNull();
  });

  it("does nothing when nobody is signed in", async () => {
    const { fake, service } = setup();
    await service.rejectToken();
    expect(fake.emitted).toEqual([]);
  });
});
