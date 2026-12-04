// Turns a failed GitHub call into the bridge's error. A 401 signs the viewer out,
// but only if they're still the one who made the call.
import type { Result } from "@okaybox/contracts";
import type { GithubFailure } from "@okaybox/source-control-github";

import type { AuthService } from "../auth/authService.ts";

export type GithubAuth = Pick<AuthService, "token" | "login" | "rejectToken">;

export const signedOut = (message: string): Result<never> => ({
  ok: false,
  error: { code: "signed_out", message },
});

export async function githubFailure(
  auth: GithubAuth,
  login: string,
  result: GithubFailure,
): Promise<Result<never>> {
  if (auth.login() !== login) return signedOut("You signed out meanwhile.");
  if (result.kind === "unauthorized") {
    await auth.rejectToken();
    return signedOut("GitHub rejected the token.");
  }
  const code = result.kind === "rate_limited" ? "rate_limited" : "github_error";
  return { ok: false, error: { code, message: result.message } };
}
