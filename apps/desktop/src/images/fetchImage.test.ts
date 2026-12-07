import { describe, expect, it } from "vitest";

import { fetchImage, MAX_IMAGE_BYTES } from "./fetchImage.ts";

interface Seen {
  url: string;
  auth: string | null;
  redirect: RequestRedirect | undefined;
}

/** A fetch that answers from `routes` by address and records what it was asked. */
function fake(routes: Record<string, () => Response>) {
  const seen: Seen[] = [];
  const fetchFn: typeof fetch = async (input, init) => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    seen.push({ url, auth: headers.Authorization ?? null, redirect: init?.redirect });
    const route = routes[url];
    return route ? route() : new Response("", { status: 404 });
  };
  return { fetchFn, seen };
}

const png = (bytes = 4, headers: Record<string, string> = {}) =>
  new Response(new Uint8Array(bytes), { headers: { "Content-Type": "image/png", ...headers } });

const redirect = (location: string) =>
  new Response(null, { status: 302, headers: { Location: location } });

const AVATAR = "https://avatars.githubusercontent.com/u/1?v=4";

const offline: typeof fetch = async () => {
  throw new Error("ENOTFOUND");
};
const ATTACHMENT = "https://github.com/user-attachments/assets/abc";
const SIGNED = "https://private-user-images.githubusercontent.com/1/abc.png?jwt=x";

describe("fetchImage", () => {
  it("fetches an allowed image, without the token on a public host", async () => {
    const { fetchFn, seen } = fake({ [AVATAR]: () => png(3) });
    const result = await fetchImage(AVATAR, { token: "t", fetchFn });
    expect(result).toEqual({
      ok: true,
      image: { type: "image/png", bytes: expect.any(Uint8Array) },
    });
    expect(result.ok && result.image.bytes.byteLength).toBe(3);
    expect(seen).toEqual([{ url: AVATAR, auth: null, redirect: "manual" }]);
  });

  it("sends the token to github.com, and follows a redirect to a signed address without it", async () => {
    const { fetchFn, seen } = fake({
      [ATTACHMENT]: () => redirect(SIGNED),
      [SIGNED]: () => png(),
    });
    const result = await fetchImage(ATTACHMENT, { token: "t", fetchFn });
    expect(result.ok).toBe(true);
    expect(seen.map(({ url, auth }) => [url, auth])).toEqual([
      [ATTACHMENT, "Bearer t"],
      [SIGNED, null],
    ]);
  });

  it("sends the token to raw.githubusercontent.com, and nothing without one", async () => {
    const raw = "https://raw.githubusercontent.com/o/r/main/a.png";
    const signedIn = fake({ [raw]: () => png() });
    await fetchImage(raw, { token: "t", fetchFn: signedIn.fetchFn });
    expect(signedIn.seen[0]?.auth).toBe("Bearer t");
    const signedOut = fake({ [raw]: () => png() });
    await fetchImage(raw, { token: null, fetchFn: signedOut.fetchFn });
    expect(signedOut.seen[0]?.auth).toBeNull();
  });

  it("refuses a host outside the list without asking it", async () => {
    const { fetchFn, seen } = fake({});
    const result = await fetchImage("https://example.com/a.png", { token: "t", fetchFn });
    expect(result).toEqual({ ok: false, reason: "Not from an allowed GitHub host." });
    expect(seen).toEqual([]);
  });

  it.each([
    ["another host", "https://example.com/a.png"],
    ["plain http", "http://avatars.githubusercontent.com/u/1"],
    ["a relative address to a host outside", "//example.com/a.png"],
  ])("stops at a redirect to %s", async (_name, location) => {
    const { fetchFn, seen } = fake({ [ATTACHMENT]: () => redirect(location) });
    const result = await fetchImage(ATTACHMENT, { token: "t", fetchFn });
    expect(result).toEqual({ ok: false, reason: "Not from an allowed GitHub host." });
    expect(seen).toHaveLength(1);
  });

  it("follows a relative redirect on the same host, up to five", async () => {
    const routes: Record<string, () => Response> = {};
    for (let i = 0; i < 6; i++) {
      routes[`https://github.com/${i}`] = () => redirect(`/${i + 1}`);
    }
    const { fetchFn, seen } = fake(routes);
    const result = await fetchImage("https://github.com/0", { token: null, fetchFn });
    expect(result).toEqual({ ok: false, reason: "Too many redirects." });
    expect(seen).toHaveLength(6);
  });

  it.each([
    ["HTML", () => new Response("<script>", { headers: { "Content-Type": "text/html" } })],
    ["no type", () => new Response("x")],
    ["a failure", () => new Response("", { status: 404 })],
    ["a redirect without a place", () => new Response(null, { status: 302 })],
  ])("refuses %s", async (_name, route) => {
    const { fetchFn } = fake({ [AVATAR]: route });
    expect((await fetchImage(AVATAR, { token: null, fetchFn })).ok).toBe(false);
  });

  it("refuses an image over 10 MB, by its length or by what arrives", async () => {
    const said = fake({
      [AVATAR]: () => png(1, { "Content-Length": String(MAX_IMAGE_BYTES + 1) }),
    });
    expect(await fetchImage(AVATAR, { token: null, fetchFn: said.fetchFn })).toEqual({
      ok: false,
      reason: "Too large.",
    });
    const sent = fake({ [AVATAR]: () => png(MAX_IMAGE_BYTES + 1) });
    expect(await fetchImage(AVATAR, { token: null, fetchFn: sent.fetchFn })).toEqual({
      ok: false,
      reason: "Too large.",
    });
  });

  it("takes a type with parameters, and says why a fetch failed", async () => {
    const typed = fake({
      [AVATAR]: () => png(1, { "Content-Type": "IMAGE/SVG+XML; charset=utf-8" }),
    });
    const result = await fetchImage(AVATAR, { token: null, fetchFn: typed.fetchFn });
    expect(result.ok && result.image.type).toBe("image/svg+xml");
    expect(await fetchImage(AVATAR, { token: null, fetchFn: offline })).toEqual({
      ok: false,
      reason: "Couldn't fetch it: ENOTFOUND",
    });
  });
});
