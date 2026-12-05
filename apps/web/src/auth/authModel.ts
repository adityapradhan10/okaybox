// Sign-in state for the UI: the latest AuthState from main, whether a call is
// in flight, and the last error to show.
import type { AuthState, DesktopBridge, Result } from "@okaybox/contracts";

import { createStore, type Store } from "../store.ts";

interface AuthView {
  /** Null until main first answers. */
  auth: AuthState | null;
  busy: boolean;
  error: string | null;
}

export interface AuthModel {
  store: Store<AuthView>;
  start(): void;
  continueAs(login: string): Promise<void>;
  startDeviceFlow(): Promise<void>;
  checkAgain(): Promise<void>;
  signOut(): Promise<void>;
}

export function createAuthModel(bridge: DesktopBridge["auth"]): AuthModel {
  const store = createStore<AuthView>({ auth: null, busy: false, error: null });

  const run = async (call: () => Promise<Result<AuthState>>): Promise<void> => {
    store.set({ ...store.get(), busy: true, error: null });
    const result = await call();
    store.set(
      result.ok
        ? { auth: result.value, busy: false, error: null }
        : { ...store.get(), busy: false, error: result.error.message },
    );
  };

  return {
    store,
    start() {
      bridge.onChange((auth) => store.set({ ...store.get(), auth }));
      void run(() => bridge.getState());
    },
    continueAs: (login) => run(() => bridge.useGhCli(login)),
    startDeviceFlow: () => run(() => bridge.startDeviceFlow()),
    checkAgain: () => run(() => bridge.getState()),
    signOut: () => run(() => bridge.signOut()),
  };
}
