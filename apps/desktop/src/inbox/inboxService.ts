// The inbox for the signed-in viewer, held in main. Launch shows the viewer's
// cached inbox before any network call; refreshes run one at a time, write the
// cache, and back off when GitHub says no. A viewer change drops the previous
// viewer's inbox from memory. See docs/internals/04_github.md.
//
// Orgs okaybox can't read come from the partial errors of the org lookup and
// the search. The viewer can hide any org's PRs, and their own; either takes
// effect at once, as does the rest of the sidebar's layout.
import type {
  AuthSource,
  Inbox,
  InboxLayout,
  InboxProblem,
  OrgAccess,
  OrgStatus,
  Result,
} from "@okaybox/contracts";
import type {
  GraphqlResult,
  InboxFetch,
  InboxViewer,
  OrgAccessEntry,
  ViewerOrgs,
} from "@okaybox/source-control-github";

import type { AuthService } from "../auth/authService.ts";
import type { WriteQueue } from "../data/writeQueue.ts";
import type { Settings, SettingsStore } from "../settings/settingsFile.ts";
import { afterFailure, afterSuccess, NO_BACKOFF, type Backoff } from "./backoff.ts";
import type { CachedInbox, InboxCache } from "./inboxCache.ts";
import { choicesIn, isHidden, listed, NO_CHOICES, withOrg } from "./choices.ts";
import { mergeOrgs } from "./orgs.ts";

export interface InboxDeps {
  auth: Pick<AuthService, "token" | "login" | "source" | "rejectToken">;
  settings: SettingsStore;
  /** Cache writes, settings writes and clearing go through it. */
  inOrder: WriteQueue;
  fetchOrgs(token: string, login: string): Promise<GraphqlResult<ViewerOrgs>>;
  fetchInbox(token: string, viewer: InboxViewer): Promise<InboxFetch>;
  /** The GitHub page that fixes an org's access, for how the viewer signed in. */
  fixUrl(org: string, access: OrgAccess, source: AuthSource): string | undefined;
  cache: InboxCache;
  now(): number;
  /** Pushes a new inbox to the renderer. */
  emit(inbox: Inbox): void;
}

export interface Pacing {
  /** When the last refresh started, in ms. */
  lastAttemptAt: number | null;
  /** No background refresh before this time. */
  retryAt: number | null;
}

export interface InboxService {
  get(): Promise<Result<Inbox>>;
  /** A refresh the viewer asked for (launch, sign-in, R). Waits out a rate limit, nothing else. */
  refresh(): Promise<Result<void>>;
  /** A refresh on a timer or focus. Skipped while backing off or stopped. */
  refreshInBackground(): Promise<Result<void>>;
  /** Leaves an org's PRs out of the inbox, or brings them back. Returns the new inbox. */
  setOrgHidden(org: string, hidden: boolean): Promise<Result<Inbox>>;
  /** Changes the sidebar's layout and saves it. Returns the new inbox. */
  setLayout(change: Partial<InboxLayout>): Promise<Result<Inbox>>;
  /**
   * Forgets the inbox and runs `remove` once pending writes are done. Later writes wait for it,
   * and a refresh that started before never writes again. Call after signing out.
   */
  clear(remove: () => Promise<void>): Promise<void>;
  pacing(): Pacing;
}

/** One call's viewer, and whether its answer still counts. */
interface Run {
  login: string;
  /** False once the viewer is no longer signed in, or local data was cleared. */
  valid(): boolean;
}

type Failure = Extract<InboxFetch, { ok: false }>;

const SIGNED_OUT: Result<never> = {
  ok: false,
  error: { code: "signed_out", message: "Sign in to see your inbox." },
};
const DONE: Result<void> = { ok: true, value: undefined };
const NOTHING: CachedInbox | null = null;
const EMPTY = { items: [], orgs: [], refreshedAt: null };

const toError = (problem: InboxProblem): Result<never> => ({
  ok: false,
  error: {
    code: problem.kind === "rate_limited" ? "rate_limited" : "github_error",
    message: problem.message,
  },
});

export function createInboxService(deps: InboxDeps): InboxService {
  // Everything below belongs to `owner`; a new viewer starts over.
  let owner: string | null = null;
  let data = NOTHING;
  let choices = NO_CHOICES;
  // The cached inbox and settings, read once per viewer.
  let diskRead: Promise<void> | null = null;
  // Kept for the viewer only while every org is readable; otherwise asked again each
  // refresh, so a fixed org shows up without restarting.
  let orgs: ViewerOrgs | null = null;
  let problem: InboxProblem | null = null;
  let backoff: Backoff = NO_BACKOFF;
  let lastAttemptAt: number | null = null;
  let clears = 0;
  // The refresh running now, and whose it is: a new viewer never joins the last one's.
  let inFlight: { login: string; run: Promise<Result<void>> } | null = null;

  const toStatus = (org: OrgAccessEntry): OrgStatus => {
    const fixUrl = deps.fixUrl(org.login, org.access, deps.auth.source() ?? "gh-cli");
    return { ...org, hidden: isHidden(choices, org.login), ...(fixUrl ? { fixUrl } : {}) };
  };

  /** The inbox as the renderer sees it: hidden orgs and own PRs applied, fixes linked. */
  const view = (): Inbox => {
    const { items, orgs: known, refreshedAt } = data ?? EMPTY;
    return {
      items: listed(choices, items),
      layout: choices.layout,
      orgs: known.map(toStatus),
      refreshedAt,
      refreshing: inFlight !== null && inFlight.login === owner,
      problem,
    };
  };

  const publish = () => deps.emit(view());

  const runFor = (login: string): Run => {
    const since = clears;
    return { login, valid: () => since === clears && deps.auth.login() === login };
  };

  const startOver = (login: string | null) => {
    owner = login;
    data = NOTHING;
    choices = NO_CHOICES;
    diskRead = null;
    orgs = null;
    problem = null;
    backoff = NO_BACKOFF;
    lastAttemptAt = null;
  };

  /** Starts over when the viewer changed since the last call, or signed out. */
  const forViewer = (login: string | null) => {
    if (owner !== login) startOver(login);
  };

  /** Loads the viewer's cached inbox and the settings once, after any write still running. */
  const loadDisk = (login: string): Promise<void> => {
    if (diskRead) return diskRead;
    const mine: Promise<void> = deps
      .inOrder(() => Promise.all([deps.cache.read(login), deps.settings.read()]))
      .then(([cached, settings]) => {
        if (diskRead !== mine) return; // another viewer, or cleared meanwhile
        choices = choicesIn(settings);
        data ??= cached;
      });
    diskRead = mine;
    return mine;
  };

  /** The viewer's orgs and teams. If they can't be read, go on with the last known orgs. */
  const orgsFor = async (token: string, run: Run): Promise<ViewerOrgs | "unauthorized"> => {
    if (orgs) return orgs;
    const result = await deps.fetchOrgs(token, run.login);
    if (!result.ok) {
      return result.kind === "unauthorized"
        ? "unauthorized"
        : { teams: [], orgs: data?.orgs ?? [] };
    }
    const allReadable = result.data.orgs.every((org) => org.access === "ok");
    if (owner === run.login && run.valid() && allReadable) orgs = result.data;
    return result.data;
  };

  const failure = async (run: Run, result: Failure): Promise<Result<void>> => {
    if (!run.valid()) return SIGNED_OUT; // the viewer changed meanwhile
    if (result.kind === "unauthorized") {
      await deps.auth.rejectToken();
      return SIGNED_OUT;
    }
    // Offline isn't GitHub saying no: try again on the next tick, no back-off.
    if (result.kind !== "offline") {
      const said = result.kind === "rate_limited" ? result.retryAt : null;
      backoff = afterFailure(backoff, said, deps.now());
    }
    problem = { kind: result.kind, message: result.message, retryAt: backoff.retryAt };
    return toError(problem);
  };

  const succeeded = (
    { login }: Run,
    known: OrgAccessEntry[],
    result: Extract<InboxFetch, { ok: true }>,
  ) => {
    const snapshot: CachedInbox = {
      items: result.items,
      orgs: mergeOrgs(known, result.blocked),
      refreshedAt: deps.now(),
    };
    data = snapshot;
    problem = null;
    backoff = afterSuccess(result.budget);
    // The cache can always be rebuilt, so a failed write only costs the next cold start.
    deps.inOrder(() => deps.cache.write(login, snapshot)).catch(() => undefined);
  };

  const fetchNow = async (run: Run): Promise<Result<void>> => {
    const token = deps.auth.token();
    if (!token || !run.valid()) return SIGNED_OUT;
    const viewerOrgs = await orgsFor(token, run);
    if (viewerOrgs === "unauthorized") {
      return failure(run, { ok: false, kind: "unauthorized", message: "" });
    }
    if (!run.valid()) return SIGNED_OUT;
    const result = await deps.fetchInbox(token, { login: run.login, teams: viewerOrgs.teams });
    if (!result.ok) return failure(run, result);
    if (!run.valid()) return SIGNED_OUT;
    succeeded(run, viewerOrgs.orgs, result);
    return DONE;
  };

  /** One refresh at a time per viewer: a second call while one runs joins it. */
  const start = (login: string): Promise<Result<void>> => {
    if (inFlight?.login === login) return inFlight.run;
    lastAttemptAt = deps.now();
    const run = runFor(login);
    const mine = {
      login,
      // Show "refreshing" over the cached list, never over an empty one.
      run: loadDisk(login)
        .then(() => {
          if (owner === login && run.valid()) publish();
          return fetchNow(run);
        })
        .finally(() => {
          if (inFlight === mine) inFlight = null;
          if (owner === login && run.valid()) publish();
        }),
    };
    inFlight = mine;
    return mine.run;
  };

  /** The signed-in viewer, after dropping anything held for someone else. */
  const current = (): string | null => {
    const login = deps.auth.login();
    forViewer(login);
    return login;
  };

  const waiting = (until: number | null) => until !== null && deps.now() < until;

  /** Saves a change to the settings, applies it, and returns the new inbox. */
  const save = async (change: (before: Settings) => Partial<Settings>) => {
    const login = current();
    if (!login) return SIGNED_OUT;
    const run = runFor(login);
    await loadDisk(login);
    if (!run.valid()) return SIGNED_OUT;
    return deps.inOrder(async () => {
      const before = await deps.settings.read();
      const after = { ...before, ...change(before) };
      await deps.settings.write(after);
      if (!run.valid()) return SIGNED_OUT;
      choices = choicesIn(after);
      publish();
      return { ok: true, value: view() } as const;
    });
  };

  return {
    async get() {
      const login = current();
      if (!login) return SIGNED_OUT;
      await loadDisk(login);
      return { ok: true, value: view() };
    },
    refresh() {
      const login = current();
      if (!login) return Promise.resolve(SIGNED_OUT);
      // GitHub said when to come back; asking again sooner only extends the limit.
      if (problem?.kind === "rate_limited" && waiting(problem.retryAt)) {
        return Promise.resolve(toError(problem));
      }
      return start(login);
    },
    refreshInBackground() {
      const login = current();
      if (!login) return Promise.resolve(SIGNED_OUT);
      if (backoff.stopped || waiting(backoff.retryAt)) return Promise.resolve(DONE);
      return start(login);
    },
    setOrgHidden: (org, hidden) =>
      save(({ hiddenOrgs }) => ({ hiddenOrgs: withOrg(hiddenOrgs, org, hidden) })),
    setLayout: (change) => save(({ inbox }) => ({ inbox: { ...inbox, ...change } })),
    clear(remove) {
      clears += 1;
      inFlight = null;
      startOver(null);
      return deps.inOrder(remove);
    },
    pacing: () => ({ lastAttemptAt, retryAt: backoff.retryAt }),
  };
}
