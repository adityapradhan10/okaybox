// Who the viewer is, and the token main uses for them. One viewer at a time,
// from one of two sources: a `gh` login or okaybox's own device sign-in.
// The token stays in this closure and is never sent to the renderer; only a
// device-flow token is written to disk, encrypted. See docs/internals/04_github.md#sign-in.
import type { AuthSource, AuthState, Result } from "@okaybox/contracts";
import type {
  DeviceCode,
  DeviceCodeResult,
  GhLogins,
  PollResult,
  Viewer,
  ViewerResult,
} from "@okaybox/source-control-github";

import type { AccountStore, RememberedAccount } from "./accountFile.ts";
import type { StoredToken, TokenStore } from "./tokenStore.ts";

export interface AuthDeps {
  ghLogins(): Promise<GhLogins>;
  ghToken(login: string): Promise<string | null>;
  fetchViewer(token: string): Promise<ViewerResult>;
  account: AccountStore;
  device: {
    requestCode(): Promise<DeviceCodeResult>;
    poll(code: DeviceCode, isCancelled: () => boolean): Promise<PollResult>;
    /** Copies the user code to the clipboard and opens the verification page. */
    present(code: DeviceCode): void;
    tokens: TokenStore;
  };
  now(): number;
  /** Pushes a changed state to the renderer. */
  emit(state: AuthState): void;
}

export interface AuthService {
  getState(): Promise<Result<AuthState>>;
  useGhCli(login: string): Promise<Result<AuthState>>;
  startDeviceFlow(): Promise<Result<AuthState>>;
  /** Signs out, or cancels a device sign-in that is waiting for approval. */
  signOut(): Promise<Result<AuthState>>;
  /** The signed-in viewer's token, for GitHub calls made by main. */
  token(): string | null;
  /** The signed-in viewer's login. */
  login(): string | null;
  /** How the signed-in viewer signed in. */
  source(): AuthSource | null;
  /** GitHub answered 401 to a call with token(): sign out and say why. */
  rejectToken(): Promise<void>;
}

type SignedIn = Extract<AuthState, { status: "signed-in" }>;
type Pending = Extract<AuthState, { status: "pending" }>;

const messages = {
  lost: (source: AuthSource, login: string) =>
    source === "gh-cli"
      ? `@${login} is no longer signed in to gh.`
      : `okaybox's saved sign-in for @${login} is gone. Sign in again.`,
  rejected: (source: AuthSource, login: string) =>
    source === "gh-cli"
      ? `GitHub no longer accepts the gh token for @${login}. Run gh auth login to sign in again.`
      : `GitHub no longer accepts okaybox's sign-in for @${login}. Sign in again.`,
  locked: (login: string) =>
    `okaybox couldn't unlock its saved sign-in for @${login}. Unlock your system keyring and reopen okaybox, or sign in again.`,
  failed: (error: unknown) =>
    `Couldn't finish signing in: ${error instanceof Error ? error.message : String(error)}`,
};

const fromGh = (ghToken: string | null): StoredToken =>
  ghToken ? { status: "found", token: ghToken } : { status: "missing" };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });

export function createAuthService(deps: AuthDeps): AuthService {
  let token: string | null = null;
  let signedIn: SignedIn | null = null;
  let pending: Pending | null = null;
  let reason: string | undefined;
  let restoring: Promise<void> | null = null;
  // Bumped whenever the viewer changes, so a device flow or check still in flight is ignored.
  let generation = 0;
  // Disk writes run one at a time, in the order they were asked for, so a sign-out
  // that lands while a sign-in is still saving always has the last word.
  let writes: Promise<void> = Promise.resolve();

  const inOrder = (write: () => Promise<void>): Promise<void> => {
    const next = writes.then(write);
    writes = next.catch(() => undefined);
    return next;
  };

  const save = (account: RememberedAccount | null, stored: string | null) =>
    inOrder(async () => {
      await deps.device.tokens.write(stored);
      await deps.account.write(account);
    });

  const signedOut = async (): Promise<AuthState> => {
    const { logins: ghLogins, outdated } = await deps.ghLogins();
    return {
      status: "signed-out",
      ghLogins,
      ...(reason === undefined ? {} : { reason }),
      ...(outdated === undefined ? {} : { ghOutdated: outdated }),
    };
  };

  const current = async (): Promise<AuthState> => signedIn ?? pending ?? (await signedOut());

  /** Forgets the viewer and any stored token, remembers why, and tells the renderer. */
  const forget = async (why: string | undefined): Promise<AuthState> => {
    generation += 1;
    token = null;
    signedIn = null;
    pending = null;
    reason = why;
    await save(null, null).catch(() => undefined);
    const state = await signedOut();
    deps.emit(state);
    return state;
  };

  /**
   * Makes `viewer` the one signed-in viewer. Choosing a source drops the other's token.
   * If saving fails (a Keychain prompt denied, say), the sign-in lasts for this session.
   * Null when the viewer changed meanwhile (cancelled, signed out or in again).
   */
  const signIn = async (
    source: AuthSource,
    newToken: string,
    viewer: Viewer,
  ): Promise<SignedIn | null> => {
    generation += 1;
    const mine = generation;
    const device = source === "device-flow";
    let sessionOnly = device && !(await deps.device.tokens.canStore());
    if (mine !== generation) return null;
    try {
      await save(
        sessionOnly ? null : { source, ...viewer },
        device && !sessionOnly ? newToken : null,
      );
    } catch {
      sessionOnly = true;
      await save(null, null).catch(() => undefined);
    }
    if (mine !== generation) return null;
    token = newToken;
    reason = undefined;
    pending = null;
    signedIn = { status: "signed-in", source, ...viewer, ...(sessionOnly ? { sessionOnly } : {}) };
    deps.emit(signedIn);
    return signedIn;
  };

  /** Checks the restored token with GitHub without holding up start-up. */
  const verify = async (restored: SignedIn, restoredToken: string): Promise<void> => {
    const result = await deps.fetchViewer(restoredToken);
    if (signedIn !== restored) return; // signed out or in again meanwhile
    if (!result.ok) {
      // Offline or GitHub down: keep the viewer; later calls will say what failed.
      if (result.unauthorized) await forget(messages.rejected(restored.source, restored.login));
      return;
    }
    if (result.viewer.avatarUrl === restored.avatarUrl) return;
    signedIn = { ...restored, ...result.viewer };
    deps.emit(signedIn);
    const account = { source: restored.source, ...result.viewer };
    await inOrder(() => deps.account.write(account)).catch(() => undefined);
  };

  /**
   * At launch: sign back in as the remembered viewer, with the token from its source.
   * A saved token that can't be decrypted right now (keyring locked) is kept for the
   * next launch; one that is gone is forgotten.
   */
  const restore = async (): Promise<void> => {
    const remembered = await deps.account.read();
    if (!remembered) return;
    const { source, login, avatarUrl } = remembered;
    const stored =
      source === "gh-cli" ? fromGh(await deps.ghToken(login)) : await deps.device.tokens.read();
    if (stored.status === "locked") {
      reason = messages.locked(login);
      return;
    }
    if (stored.status === "missing") {
      await forget(messages.lost(source, login));
      return;
    }
    const restoredToken = stored.token;
    token = restoredToken;
    signedIn = { status: "signed-in", source, login, avatarUrl };
    void verify(signedIn, restoredToken);
  };

  const restored = (): Promise<void> => (restoring ??= restore());

  /** Waits for approval in the browser, then signs in. Runs after startDeviceFlow returns. */
  const finishDeviceFlow = async (flow: number, code: DeviceCode): Promise<void> => {
    const polled = await deps.device.poll(code, () => flow !== generation);
    if (flow !== generation) return;
    if (!polled.ok) {
      await forget(polled.message);
      return;
    }
    const result = await deps.fetchViewer(polled.token);
    if (flow !== generation) return;
    if (result.ok) await signIn("device-flow", polled.token, result.viewer);
    else await forget(result.message);
  };

  return {
    async getState() {
      await restored();
      return ok(await current());
    },

    async useGhCli(login) {
      await restored();
      if (!(await deps.ghLogins()).logins.includes(login)) {
        return {
          ok: false,
          error: { code: "invalid_input", message: `gh isn't signed in as @${login}.` },
        };
      }
      const newToken = await deps.ghToken(login);
      if (!newToken) return ok(await forget(messages.lost("gh-cli", login)));
      const result = await deps.fetchViewer(newToken);
      if (result.ok)
        return ok((await signIn("gh-cli", newToken, result.viewer)) ?? (await current()));
      if (result.unauthorized) return ok(await forget(messages.rejected("gh-cli", login)));
      return { ok: false, error: { code: "github_error", message: result.message } };
    },

    async startDeviceFlow() {
      await restored();
      const requested = await deps.device.requestCode();
      if (!requested.ok) {
        return { ok: false, error: { code: "github_error", message: requested.message } };
      }
      const { code } = requested;
      generation += 1;
      pending = {
        status: "pending",
        userCode: code.userCode,
        verificationUri: code.verificationUri,
        expiresAt: deps.now() + code.expiresIn * 1000,
      };
      deps.device.present(code);
      deps.emit(pending);
      const flow = generation;
      void finishDeviceFlow(flow, code).catch(async (error: unknown) => {
        if (flow === generation) await forget(messages.failed(error));
      });
      return ok(pending);
    },

    // Signing out, or cancelling a device sign-in, returns to the sign-in screen without a message.
    signOut: async () => ok(await forget(undefined)),

    token: () => token,
    login: () => signedIn?.login ?? null,
    source: () => signedIn?.source ?? null,
    async rejectToken() {
      if (signedIn) await forget(messages.rejected(signedIn.source, signedIn.login));
    },
  };
}
