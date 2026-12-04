// Wires the auth service to Electron and the real world: the gh CLI, GitHub,
// the clipboard, the browser, safeStorage and files under userData.
import { EventChannel } from "@okaybox/contracts";
import {
  fetchViewer,
  listGhLogins,
  pollForToken,
  readGhToken,
  requestDeviceCode,
} from "@okaybox/source-control-github";
import { app, clipboard, safeStorage, shell } from "electron";
import path from "node:path";

import { broadcast } from "../window/broadcast.ts";
import { accountFile } from "./accountFile.ts";
import { createAuthService, type AuthService } from "./authService.ts";
import { runCommand } from "./runCommand.ts";
import { tokenStore } from "./tokenStore.ts";

/** `changed` runs after every sign-in, sign-out or switch of account. */
export function createAppAuth(changed: () => void): AuthService {
  const userData = app.getPath("userData");
  return createAuthService({
    ghLogins: () => listGhLogins(runCommand),
    ghToken: (login) => readGhToken(runCommand, login),
    fetchViewer: (token) => fetchViewer(token),
    account: accountFile(path.join(userData, "account.json")),
    device: {
      requestCode: () => requestDeviceCode(),
      poll: (code, isCancelled) => pollForToken({ code, isCancelled }),
      present(code) {
        clipboard.writeText(code.userCode);
        void shell.openExternal(code.verificationUri);
      },
      tokens: tokenStore(path.join(userData, "auth"), safeStorage, process.platform),
    },
    now: Date.now,
    emit(state) {
      changed();
      broadcast(EventChannel.authChanged, state);
    },
  });
}
