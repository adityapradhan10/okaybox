// Wires the checkout service to git, the viewer's token and userData/checkouts.
import { app } from "electron";
import path from "node:path";

import type { AuthService } from "../auth/authService.ts";
import { createCheckouts, type CheckoutService } from "./checkouts.ts";
import { runGit } from "./git.ts";

export function createAppCheckouts(auth: AuthService): CheckoutService {
  return createCheckouts({
    dir: path.join(app.getPath("userData"), "checkouts"),
    git: runGit,
    auth() {
      const token = auth.token();
      const login = auth.login();
      return token && login ? { login, token } : null;
    },
    remoteUrl: (ref) => `https://github.com/${ref.owner}/${ref.repo}.git`,
  });
}
