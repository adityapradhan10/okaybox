import type { Inbox, InboxItem, Theme } from "@okaybox/contracts";
import type {
  GraphqlResult,
  InboxFetch,
  InboxViewer,
  ViewerOrgs,
} from "@okaybox/source-control-github";
import { describe, expect, it } from "vitest";

import type { CachedInbox } from "./inboxCache.ts";
import { createWriteQueue } from "../data/writeQueue.ts";
import { DEFAULT_LAYOUT } from "../settings/settingsFile.ts";
import { createInboxService } from "./inboxService.ts";

const THEME: Theme = "system";

const item: InboxItem = {
  ref: { owner: "acme", repo: "web", number: 1 },
  title: "t",
  author: "dev",
  authorIsBot: false,
  url: "u",
  isDraft: false,
  headSha: "s",
  additions: 0,
  deletions: 0,
  changedFiles: 0,
  checks: "none",
  own: false,
  requestedAt: "2026-11-01T00:00:00Z",
  requestedAtApproximate: false,
  updatedAt: "2026-11-02T00:00:00Z",
  reviewDecision: null,
  reviewers: [],
  assignees: [],
};
const rejected: Extract<InboxFetch, { ok: false }> = {
  ok: false,
  kind: "unauthorized",
  message: "",
};

const fetchedOk = (items: InboxItem[]): InboxFetch => ({
  ok: true,
  items,
  blocked: new Map(),
  budget: null,
});
const teamsOnly = (teams: string[]): GraphqlResult<ViewerOrgs> => ({
  ok: true,
  data: { teams, orgs: [] },
});

interface Options {
  teams?: GraphqlResult<ViewerOrgs>;
  /** Answers the org lookup per login, to hold one open. */
  teamsOf?: (login: string) => Promise<GraphqlResult<ViewerOrgs>>;
  inbox?: () => Promise<InboxFetch>;
  /** Cached inboxes on disk, by login. */
  cached?: Record<string, CachedInbox>;
  /** Holds each cache write open. */
  write?: () => Promise<void>;
}

const fresh = (items: InboxItem[], refreshedAt: number | null = 42): Inbox => ({
  items,
  orgs: [],
  refreshedAt,
  refreshing: false,
  problem: null,
  layout: { showOwn: true, collapsed: [], only: null },
});

function setup(options: Options = {}) {
  const state = {
    login: "octo" as string | null,
    token: "tok" as string | null,
    rejected: 0,
    teamCalls: 0,
    settings: {
      hiddenOrgs: [] as string[],
      keys: {},
      reviewersOff: [] as string[],
      inbox: DEFAULT_LAYOUT,
      theme: THEME,
    },
    viewers: [] as InboxViewer[],
    emitted: [] as Inbox[],
    written: [] as Array<[string, CachedInbox]>,
    now: 42,
  };
  const service = createInboxService({
    auth: {
      token: () => state.token,
      login: () => state.login,
      source: () => (state.login ? "device-flow" : null),
      rejectToken: async () => {
        state.rejected += 1;
      },
    },
    inOrder: createWriteQueue(),
    settings: {
      read: async () => state.settings,
      write: async (settings) => {
        state.settings = settings;
      },
    },
    fetchOrgs: async (_token, login) => {
      state.teamCalls += 1;
      if (options.teamsOf) return options.teamsOf(login);
      return options.teams ?? teamsOnly(["acme/web"]);
    },
    fetchInbox: async (_token, viewer) => {
      state.viewers.push(viewer);
      return options.inbox ? options.inbox() : fetchedOk([item]);
    },
    fixUrl: (org, access, source) => (access === "ok" ? undefined : `${source}:${access}:${org}`),
    cache: {
      read: async (login) => options.cached?.[login] ?? null,
      write: async (login, inbox) => {
        await options.write?.();
        state.written.push([login, inbox]);
      },
    },
    now: () => state.now,
    emit: (inbox) => state.emitted.push(inbox),
  });
  return { state, service };
}

describe("inbox service", () => {
  it("starts empty, then refreshes, pushes and caches the new inbox", async () => {
    const { state, service } = setup();
    expect(await service.get()).toEqual({ ok: true, value: fresh([], null) });
    expect(await service.refresh()).toEqual({ ok: true, value: undefined });
    expect(state.emitted).toEqual([{ ...fresh([], null), refreshing: true }, fresh([item])]);
    expect(await service.get()).toEqual({ ok: true, value: fresh([item]) });
    expect(state.viewers).toEqual([{ login: "octo", teams: ["acme/web"] }]);
    expect(state.written).toEqual([["octo", { items: [item], orgs: [], refreshedAt: 42 }]]);
  });

  it("returns the viewer's cached inbox without fetching", async () => {
    const { state, service } = setup({
      cached: { octo: { items: [item], orgs: [], refreshedAt: 7 } },
    });
    expect(await service.get()).toEqual({ ok: true, value: fresh([item], 7) });
    expect(state.viewers).toEqual([]);
  });

  it("shows a refresh over the cached list, not an empty one", async () => {
    const { state, service } = setup({ cached: { octo: { items: [], orgs: [], refreshedAt: 7 } } });
    await service.refresh();
    expect(state.emitted[0]).toEqual({ ...fresh([], 7), refreshing: true });
  });

  it("writes the cache in order", async () => {
    const { state, service } = setup();
    await service.refresh();
    state.now = 43;
    await service.refresh();
    await new Promise((r) => setTimeout(r, 0));
    expect(state.written.map(([, inbox]) => inbox.refreshedAt)).toEqual([42, 43]);
  });

  it("never lets the cache overwrite a newer refresh", async () => {
    const { service } = setup({ cached: { octo: { items: [], orgs: [], refreshedAt: 7 } } });
    await Promise.all([service.refresh(), service.get()]);
    expect(await service.get()).toEqual({ ok: true, value: fresh([item]) });
  });

  it("switches to the new viewer's cache and forgets the last one on sign-out", async () => {
    const other = { items: [], orgs: [], refreshedAt: 9 };
    const { state, service } = setup({ cached: { other } });
    await service.refresh();
    state.login = "other";
    expect(await service.get()).toEqual({ ok: true, value: fresh([], 9) });
    state.login = null;
    await service.get();
    state.login = "octo";
    expect(await service.get()).toEqual({ ok: true, value: fresh([], null) });
  });

  it("looks the viewer's teams up once", async () => {
    const { state, service } = setup();
    await service.refresh();
    await service.refresh();
    expect(state.teamCalls).toBe(1);
  });

  it("goes on without teams when they can't be read, and asks again next time", async () => {
    const { state, service } = setup({ teams: { ok: false, kind: "failed", message: "no" } });
    await service.refresh();
    await service.refresh();
    expect(state.viewers[0]?.teams).toEqual([]);
    expect(state.teamCalls).toBe(2);
  });

  it("joins a refresh already running", async () => {
    const { state, service } = setup();
    await Promise.all([service.refresh(), service.refresh()]);
    expect(state.viewers.length).toBe(1);
  });

  it("drops the previous viewer's inbox", async () => {
    const { state, service } = setup();
    await service.refresh();
    state.login = "other";
    expect(await service.get()).toEqual({ ok: true, value: fresh([], null) });
  });

  it("ignores an answer for a viewer who signed out meanwhile", async () => {
    let finish: ((value: InboxFetch) => void) | undefined;
    const { state, service } = setup({ inbox: () => new Promise((r) => (finish = r)) });
    const refreshing = service.refresh();
    await new Promise((r) => setTimeout(r, 0));
    state.login = null;
    finish?.(fetchedOk([item]));
    expect(await refreshing).toMatchObject({ ok: false, error: { code: "signed_out" } });
    expect(state.emitted.filter((inbox) => !inbox.refreshing)).toEqual([]);
  });

  it("doesn't let a new viewer join or inherit the previous viewer's refresh", async () => {
    let finishOcto: ((value: GraphqlResult<ViewerOrgs>) => void) | undefined;
    const { state, service } = setup({
      teamsOf: (login) =>
        login === "octo"
          ? new Promise((r) => (finishOcto = r))
          : Promise.resolve(teamsOnly(["bob-org/core"])),
    });
    const octoRefresh = service.refresh();
    await new Promise((r) => setTimeout(r, 0));
    state.login = "bob";
    await service.get();
    expect(await service.refresh()).toEqual({ ok: true, value: undefined });
    finishOcto?.(teamsOnly(["octo-org/core"]));
    expect(await octoRefresh).toMatchObject({ ok: false, error: { code: "signed_out" } });
    await service.refresh();
    expect(state.viewers).toEqual([
      { login: "bob", teams: ["bob-org/core"] },
      { login: "bob", teams: ["bob-org/core"] },
    ]);
  });

  it("doesn't sign out a new viewer when the previous viewer's teams are rejected", async () => {
    let finishOcto: ((value: GraphqlResult<ViewerOrgs>) => void) | undefined;
    const { state, service } = setup({
      teamsOf: (login) =>
        login === "octo" ? new Promise((r) => (finishOcto = r)) : Promise.resolve(teamsOnly([])),
    });
    const octoRefresh = service.refresh();
    await new Promise((r) => setTimeout(r, 0));
    state.login = "bob";
    finishOcto?.(rejected);
    await octoRefresh;
    expect(state.rejected).toBe(0);
  });

  it("refuses when nobody is signed in", async () => {
    const { state, service } = setup();
    state.login = null;
    state.token = null;
    expect(await service.get()).toMatchObject({ ok: false, error: { code: "signed_out" } });
    expect(await service.refresh()).toMatchObject({ ok: false, error: { code: "signed_out" } });
  });

  it.each([
    ["the inbox", { inbox: async () => rejected }],
    ["the teams", { teams: rejected }],
  ])(
    "sends the viewer back to sign-in when GitHub rejects the token for %s",
    async (_c, options) => {
      const { state, service } = setup(options);
      expect(await service.refresh()).toMatchObject({ ok: false, error: { code: "signed_out" } });
      expect(state.rejected).toBe(1);
    },
  );

  it.each([
    ["rate_limited", "rate_limited"],
    ["failed", "github_error"],
    ["offline", "github_error"],
  ] as const)("reports %s as %s and keeps the last inbox", async (kind, code) => {
    let fail = false;
    const { state, service } = setup({
      inbox: async () =>
        fail
          ? kind === "rate_limited"
            ? { ok: false, kind, message: "nope", retryAt: null }
            : { ok: false, kind, message: "nope" }
          : fetchedOk([item]),
    });
    await service.refresh();
    fail = true;
    expect(await service.refresh()).toEqual({ ok: false, error: { code, message: "nope" } });
    expect(await service.get()).toMatchObject({
      ok: true,
      value: { items: [item], orgs: [], refreshedAt: 42, problem: { kind, message: "nope" } },
    });
    expect(state.emitted.at(-1)?.problem?.kind).toBe(kind);
  });
});

const limited = (retryAt: number | null): InboxFetch => ({
  ok: false,
  kind: "rate_limited",
  message: "slow down",
  retryAt,
});

describe("inbox service back-off", () => {
  it("waits out a rate limit, even for a refresh by hand", async () => {
    const { state, service } = setup({ inbox: async () => limited(1000) });
    await service.refresh();
    expect(service.pacing()).toEqual({ lastAttemptAt: 42, retryAt: 1000 });
    expect(await service.refresh()).toMatchObject({ error: { code: "rate_limited" } });
    expect(await service.refreshInBackground()).toEqual({ ok: true, value: undefined });
    expect(state.viewers).toHaveLength(1);
    state.now = 1000;
    await service.refreshInBackground();
    expect(state.viewers).toHaveLength(2);
  });

  it("backs off the background refresh after failures, until it gives up", async () => {
    const { state, service } = setup({
      inbox: async () => ({ ok: false, kind: "failed", message: "502" }),
    });
    for (let i = 0; i < 6; i += 1) {
      state.now = service.pacing().retryAt ?? state.now;
      await service.refreshInBackground();
    }
    expect(state.viewers).toHaveLength(6);
    expect((await service.get()).ok && (await service.get())).toMatchObject({
      value: { problem: { kind: "failed", retryAt: null } },
    });
    state.now += 60 * 60_000;
    await service.refreshInBackground();
    expect(state.viewers).toHaveLength(6);
    await service.refresh(); // a refresh by hand still runs
    expect(state.viewers).toHaveLength(7);
  });

  it("doesn't back off while offline", async () => {
    const { state, service } = setup({
      inbox: async () => ({ ok: false, kind: "offline", message: "offline" }),
    });
    await service.refreshInBackground();
    await service.refreshInBackground();
    expect(state.viewers).toHaveLength(2);
    expect(service.pacing().retryAt).toBeNull();
  });

  it("waits for the budget to refill when it runs low", async () => {
    const budget = { limit: 5000, remaining: 10, resetAt: 5000 };
    const { service } = setup({
      inbox: async () => ({ ok: true, items: [], blocked: new Map(), budget }),
    });
    await service.refresh();
    expect(service.pacing().retryAt).toBe(5000);
  });

  it("does nothing in the background while signed out", async () => {
    const { state, service } = setup();
    state.login = null;
    expect(await service.refreshInBackground()).toMatchObject({ error: { code: "signed_out" } });
  });

  it("lists unreadable orgs with their fix, and asks about them again next time", async () => {
    const { state, service } = setup({
      teams: {
        ok: true,
        data: {
          teams: [],
          orgs: [
            { login: "acme", access: "ok" },
            { login: "sso-co", access: "needs-sso" },
          ],
        },
      },
      inbox: async () => ({
        ok: true,
        items: [item],
        blocked: new Map([
          ["SSO-co", "needs-sso"],
          ["outside", "needs-approval"],
        ]),
        budget: null,
      }),
    });
    await service.refresh();
    expect(state.emitted.at(-1)?.orgs).toEqual([
      { login: "acme", access: "ok", hidden: false },
      {
        login: "sso-co",
        access: "needs-sso",
        hidden: false,
        fixUrl: "device-flow:needs-sso:sso-co",
      },
      {
        login: "outside",
        access: "needs-approval",
        hidden: false,
        fixUrl: "device-flow:needs-approval:outside",
      },
    ]);
    await service.refresh();
    expect(state.teamCalls).toBe(2);
  });

  it("hides an org's PRs at once, and shows them again", async () => {
    const other = { ...item, ref: { ...item.ref, owner: "Other" } };
    const { state, service } = setup({ inbox: async () => fetchedOk([item, other]) });
    await service.refresh();
    const hidden = await service.setOrgHidden("acme", true);
    expect(hidden.ok && hidden.value.items).toEqual([other]);
    expect(state.settings.hiddenOrgs).toEqual(["acme"]);
    await service.setOrgHidden("other", true);
    expect(state.emitted.at(-1)?.items).toEqual([]);
    await service.setOrgHidden("ACME", false);
    expect(state.settings.hiddenOrgs).toEqual(["other"]);
    expect(state.emitted.at(-1)?.items).toEqual([item]);
  });

  it("leaves the viewer's own PRs out, and brings them back, keeping the rest of the layout", async () => {
    const own = { ...item, own: true, ref: { ...item.ref, number: 2 } };
    const { state, service } = setup({ inbox: async () => fetchedOk([item, own]) });
    await service.refresh();
    await service.setLayout({ collapsed: ["acme/web"] });
    const hidden = await service.setLayout({ showOwn: false });
    expect(hidden.ok && hidden.value.items).toEqual([item]);
    expect(state.settings.inbox).toEqual({ showOwn: false, collapsed: ["acme/web"], only: null });
    await service.setLayout({ showOwn: true, only: "acme/web" });
    expect(state.emitted.at(-1)?.items).toEqual([item, own]);
    expect(state.emitted.at(-1)?.layout).toEqual({
      showOwn: true,
      collapsed: ["acme/web"],
      only: "acme/web",
    });
  });

  it("keeps both of two quick hides", async () => {
    const { state, service } = setup();
    await Promise.all([service.setOrgHidden("a", true), service.setOrgHidden("b", true)]);
    expect(state.settings.hiddenOrgs).toEqual(["a", "b"]);
  });

  it("refuses to hide an org when nobody is signed in", async () => {
    const { state, service } = setup();
    state.login = null;
    expect(await service.setOrgHidden("acme", true)).toMatchObject({
      ok: false,
      error: { code: "signed_out" },
    });
  });
});

describe("clearing the inbox", () => {
  it("waits for a cache write that already started, then removes", async () => {
    let finish: (() => void) | undefined;
    const { state, service } = setup({ write: () => new Promise((r) => (finish = r)) });
    await service.refresh();
    state.login = null;
    const seen: number[] = [];
    const clearing = service.clear(async () => void seen.push(state.written.length));
    await new Promise((r) => setTimeout(r, 0));
    expect(seen).toEqual([]);
    finish?.();
    await clearing;
    expect(seen).toEqual([1]);
  });

  it("drops a running refresh, even when the same viewer signs back in", async () => {
    const finish: Array<(result: InboxFetch) => void> = [];
    const { state, service } = setup({ inbox: () => new Promise((r) => finish.push(r)) });
    const old = service.refresh();
    await new Promise((r) => setTimeout(r, 0));
    state.login = null;
    await service.clear(async () => {});
    state.login = "octo";
    const next = service.refresh();
    await new Promise((r) => setTimeout(r, 0));
    finish[0]?.(fetchedOk([item]));
    expect(await old).toMatchObject({ ok: false, error: { code: "signed_out" } });
    expect(state.written).toEqual([]);
    finish[1]?.(fetchedOk([]));
    expect(await next).toEqual({ ok: true, value: undefined });
    expect(await service.get()).toEqual({ ok: true, value: fresh([]) });
  });

  it("forgets the inbox and hidden orgs, and reads the disk only once it's cleared", async () => {
    const cached: Record<string, CachedInbox> = {
      octo: { items: [item], orgs: [], refreshedAt: 7 },
    };
    const { state, service } = setup({ cached });
    await service.setOrgHidden("acme", true);
    const clearing = service.clear(async () => {
      delete cached.octo;
      state.settings = {
        hiddenOrgs: [],
        keys: {},
        reviewersOff: [],
        inbox: DEFAULT_LAYOUT,
        theme: THEME,
      };
    });
    expect(await service.get()).toEqual({ ok: true, value: fresh([], null) });
    await clearing;
    await service.refresh();
    expect(await service.get()).toEqual({ ok: true, value: fresh([item]) });
  });

  it("applies hidden orgs to the cached inbox", async () => {
    const { state, service } = setup({
      cached: { octo: { items: [item], orgs: [], refreshedAt: 7 } },
    });
    state.settings = {
      hiddenOrgs: ["acme"],
      keys: {},
      reviewersOff: [],
      inbox: DEFAULT_LAYOUT,
      theme: THEME,
    };
    expect(await service.get()).toEqual({ ok: true, value: fresh([], 7) });
  });
});
