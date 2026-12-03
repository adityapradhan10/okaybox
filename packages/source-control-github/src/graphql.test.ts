import { describe, expect, it } from "vitest";

import { graphql } from "./graphql.ts";

const respond =
  (status: number, body: unknown, headers: Record<string, string> = {}): typeof fetch =>
  async () =>
    new Response(JSON.stringify(body), { status, headers });

const notJson: typeof fetch = async () => new Response("not json");

describe("graphql", () => {
  it("posts the query with the token and returns data", async () => {
    let seen: { url: string; auth: string | null; body: string } | null = null;
    const fetchFn: typeof fetch = async (url, init) => {
      seen = {
        url: String(url),
        auth: new Headers(init?.headers).get("Authorization"),
        body: String(init?.body),
      };
      return new Response(JSON.stringify({ data: { x: 1 } }));
    };
    expect(await graphql("tok", { query: "{ x }", variables: { a: 1 } }, fetchFn)).toEqual({
      ok: true,
      data: { x: 1 },
    });
    expect(seen).toEqual({
      url: "https://api.github.com/graphql",
      auth: "Bearer tok",
      body: '{"query":"{ x }","variables":{"a":1}}',
    });
  });

  it("returns partial data despite errors", async () => {
    const result = await graphql(
      "t",
      { query: "" },
      respond(200, {
        data: { x: 1 },
        errors: [
          { message: "SSO", path: ["a", 0], extensions: { saml_failure: true } },
          { message: "other" },
        ],
      }),
    );
    expect(result).toEqual({
      ok: true,
      data: { x: 1 },
      errors: [
        { message: "SSO", path: ["a", 0], samlFailure: true },
        { message: "other", path: [], samlFailure: false },
      ],
    });
  });

  it.each([
    ["a 401", respond(401, {}), "unauthorized"],
    [
      "a primary rate limit",
      respond(403, {}, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "2000000000" }),
      "rate_limited",
    ],
    ["a secondary rate limit", respond(429, {}, { "retry-after": "30" }), "rate_limited"],
    ["a 403 without rate-limit headers", respond(403, {}), "failed"],
    ["a server error", respond(502, {}), "failed"],
    ["errors and no data", respond(200, { errors: [{ message: "bad query" }] }), "failed"],
    ["no data at all", respond(200, {}), "failed"],
  ])("classifies %s", async (_case, fetchFn, kind) => {
    expect(await graphql("t", { query: "" }, fetchFn)).toMatchObject({ ok: false, kind });
  });

  it("says when GitHub can't be reached", async () => {
    const result = await graphql("t", { query: "" }, async () => {
      throw new TypeError("fetch failed");
    });
    expect(result).toEqual({
      ok: false,
      kind: "offline",
      message: "Couldn't reach GitHub: fetch failed",
    });
  });

  it("says when to retry after a rate limit", async () => {
    const primary = respond(
      403,
      {},
      { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "2000000000" },
    );
    expect(await graphql("t", { query: "" }, primary)).toMatchObject({
      retryAt: 2_000_000_000_000,
    });
    const before = Date.now();
    const secondary = await graphql("t", { query: "" }, respond(429, {}, { "retry-after": "30" }));
    expect(secondary.ok ? 0 : "retryAt" in secondary && secondary.retryAt).toBeGreaterThanOrEqual(
      before + 30_000,
    );
    expect(await graphql("t", { query: "" }, respond(429, {}))).toMatchObject({
      kind: "rate_limited",
      retryAt: null,
      message: "GitHub's rate limit was reached.",
    });
  });

  it("reads a RATE_LIMITED error in a 200 as a rate limit", async () => {
    const fetchFn = respond(
      200,
      { errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded" }] },
      { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "2000000000" },
    );
    expect(await graphql("t", { query: "" }, fetchFn)).toMatchObject({
      kind: "rate_limited",
      retryAt: 2_000_000_000_000,
    });
  });

  it("fails on an unreadable answer", async () => {
    expect(await graphql("t", { query: "" }, notJson)).toMatchObject({ ok: false, kind: "failed" });
  });
});
