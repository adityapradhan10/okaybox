// Reads the user's existing `gh` CLI login. okaybox never changes gh's state:
// no `gh auth switch`, no `gh auth logout`. See docs/internals/04_github.md.

/** What running a command produced. Null when it couldn't start (gh not installed). */
type CommandOutput = { code: number; stdout: string } | null;

export type RunCommand = (file: string, args: string[]) => Promise<CommandOutput>;

const HOST = "github.com";

// GitHub logins: letters, digits and single hyphens; enterprise managed users add `_shortcode`.
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

export const isGitHubLogin = (value: unknown): value is string =>
  typeof value === "string" && LOGIN.test(value);

interface GhAccount {
  login?: unknown;
  active?: unknown;
}

/** The github.com accounts in gh's JSON, or null when the output isn't JSON. */
const parseAccounts = (stdout: string): GhAccount[] | null => {
  try {
    const parsed: unknown = JSON.parse(stdout);
    const hosts = (parsed as { hosts?: Record<string, unknown> } | null)?.hosts;
    const accounts = hosts?.[HOST];
    return Array.isArray(accounts) ? (accounts as GhAccount[]) : [];
  } catch {
    return null;
  }
};

/** The first gh release whose `gh auth status` answers in JSON. */
const MIN_GH = [2, 81, 0] as const;

export interface GhLogins {
  /** github.com accounts gh is signed in to, its active account first. */
  logins: string[];
  /** The installed gh version, when it's too old for okaybox to read its accounts. */
  outdated?: string;
}

const isOlder = (version: number[], than: readonly number[]): boolean => {
  for (const [i, part] of than.entries()) {
    const own = version[i] ?? 0;
    if (own !== part) return own < part;
  }
  return false;
};

/** The installed gh version if it predates JSON output from `gh auth status`, else null. */
async function outdatedGh(run: RunCommand): Promise<string | null> {
  const out = await run("gh", ["--version"]);
  const version = /gh version (\d+)\.(\d+)\.(\d+)/.exec(out?.stdout ?? "");
  if (!version) return null;
  const parts = version.slice(1).map(Number);
  return isOlder(parts, MIN_GH) ? parts.join(".") : null;
}

/**
 * The github.com accounts gh is signed in to, its active account first.
 * Empty when gh is missing, signed out, or signed in only to other hosts.
 * Accounts whose token gh couldn't check (offline, say) are still listed;
 * GitHub's answer to `GET /user` decides whether a token works.
 * A gh too old to answer in JSON is reported, so the viewer is told to update it.
 */
export async function listGhLogins(run: RunCommand): Promise<GhLogins> {
  // `gh auth status` exits non-zero when any account has a problem, but still prints them all.
  const out = await run("gh", ["auth", "status", "--hostname", HOST, "--json", "hosts"]);
  if (!out) return { logins: [] };
  const accounts = parseAccounts(out.stdout);
  if (!accounts) {
    const outdated = await outdatedGh(run);
    return outdated ? { logins: [], outdated } : { logins: [] };
  }
  const logins = accounts
    .toSorted((a, b) => Number(b.active === true) - Number(a.active === true))
    .map((a) => a.login)
    .filter(isGitHubLogin);
  return { logins: [...new Set(logins)] };
}

/** The token gh holds for `login` on github.com, or null if it has none. */
export async function readGhToken(run: RunCommand, login: string): Promise<string | null> {
  if (!isGitHubLogin(login)) return null;
  const out = await run("gh", ["auth", "token", "--hostname", HOST, "--user", login]);
  const token = out?.code === 0 ? out.stdout.trim() : "";
  return token === "" ? null : token;
}
