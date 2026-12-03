import { describe, expect, it } from "vitest";

import { checkPullRequest, fetchViewer, isPullRequestRef } from "./api.ts";

const respond =
  (status: number, body: unknown = {}): typeof fetch =>
  async () =>
    new Response(JSON.stringify(body), { status });

describe("fetchViewer", () => {
  it("returns the login and avatar", async () => {
    const result = await fetchViewer(
      "t",
      respond(200, { login: "octo", avatar_url: "https://a/1" }),
    );
    expect(result).toEqual({ ok: true, viewer: { login: "octo", avatarUrl: "https://a/1" } });
  });

  it("sends the token as a bearer token to GET /user", async () => {
    let seen: { url: string; auth: string | null } | null = null;
    const fetchFn: typeof fetch = async (url, init) => {
      seen = { url: String(url), auth: new Headers(init?.headers).get("Authorization") };
      return new Response("{}", { status: 500 });
    };
    await fetchViewer("secret", fetchFn);
    expect(seen).toEqual({ url: "https://api.github.com/user", auth: "Bearer secret" });
  });

  it("flags a rejected token", async () => {
    const result = await fetchViewer("t", respond(401));
    expect(result).toMatchObject({ ok: false, unauthorized: true });
  });

  it.each([
    ["a server error", respond(502)],
    ["an unexpected body", respond(200, { login: 1 })],
    [
      "a network failure",
      async () => {
        throw new TypeError("fetch failed");
      },
    ],
  ])("reports %s without calling the token rejected", async (_case, fetchFn) => {
    const result = await fetchViewer("t", fetchFn as typeof fetch);
    expect(result).toMatchObject({ ok: false, unauthorized: false });
  });
});

describe("isPullRequestRef", () => {
  it("accepts a well-formed ref", () => {
    expect(isPullRequestRef({ owner: "acme-co", repo: "web.app_2", number: 7 })).toBe(true);
  });

  it.each([
    null,
    "acme/web#7",
    { owner: "acme", repo: "web" },
    { owner: "-acme", repo: "web", number: 7 },
    { owner: "acme", repo: "..", number: 7 },
    { owner: "acme", repo: "web/../x", number: 7 },
    { owner: "acme", repo: "web", number: 0 },
    { owner: "acme", repo: "web", number: 1.5 },
    { owner: "acme", repo: "web", number: "7" },
  ])("refuses %o", (value) => {
    expect(isPullRequestRef(value)).toBe(false);
  });
});

describe("checkPullRequest", () => {
  const ref = { owner: "acme", repo: "web", number: 7 };

  it("sends the stored ETag and reads a 304 as unchanged", async () => {
    let seen: string | null = null;
    const fetchFn: typeof fetch = async (url, init) => {
      seen = `${String(url)} ${new Headers(init?.headers).get("If-None-Match")}`;
      return new Response(null, { status: 304 });
    };
    const result = await checkPullRequest("t", { ref, etag: 'W/"abc"' }, fetchFn);
    expect(result).toEqual({ ok: true, status: "unchanged" });
    expect(seen).toBe('https://api.github.com/repos/acme/web/pulls/7 W/"abc"');
  });

  it("returns the head commit and the new ETag when the PR changed", async () => {
    let conditional = true;
    const fetchFn: typeof fetch = async (_url, init) => {
      conditional = new Headers(init?.headers).has("If-None-Match");
      return new Response(JSON.stringify({ head: { sha: "h2" } }), { headers: { etag: '"e2"' } });
    };
    expect(await checkPullRequest("t", { ref, etag: null }, fetchFn)).toEqual({
      ok: true,
      status: "changed",
      headSha: "h2",
      etag: '"e2"',
    });
    expect(conditional).toBe(false);
  });

  it.each([
    ["a rejected token", respond(401), "unauthorized"],
    ["an unexpected body", respond(200, { head: {} }), "failed"],
    [
      "a network failure",
      async () => {
        throw new TypeError("fetch failed");
      },
      "failed",
    ],
  ])("reports %s", async (_case, fetchFn, kind) => {
    const result = await checkPullRequest("t", { ref, etag: null }, fetchFn as typeof fetch);
    expect(result).toMatchObject({ ok: false, kind });
  });
});
