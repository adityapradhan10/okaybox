import { describe, expect, it } from "vitest";

import { fetchOwnReviews, postReview, type ReviewRequest } from "./postReview.ts";

const ref = { owner: "acme", repo: "web", number: 7 };
const request: ReviewRequest = {
  ref,
  event: "COMMENT",
  summary: "",
  headSha: "h1",
  comments: [
    { path: "a.ts", side: "RIGHT", line: 4, body: "One line" },
    { path: "a.ts", side: "LEFT", line: 8, endLine: 10, body: "A range" },
  ],
};

const answer = (status: number, body: unknown) => {
  const sent: Array<{ url: string; method: string | undefined; body: unknown }> = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    sent.push({ url, method: init.method, body: JSON.parse(String(init.body)) });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { sent, fetchFn };
};

describe("postReview", () => {
  it("sends everything in one request, on the commit asked for", async () => {
    const { sent, fetchFn } = answer(200, { html_url: "https://github.com/r" });
    expect(await postReview("t", request, fetchFn)).toEqual({
      ok: true,
      url: "https://github.com/r",
    });
    expect(sent).toEqual([
      {
        url: "https://api.github.com/repos/acme/web/pulls/7/reviews",
        method: "POST",
        body: {
          commit_id: "h1",
          event: "COMMENT",
          body: "",
          comments: [
            { path: "a.ts", side: "RIGHT", line: 4, body: "One line" },
            {
              path: "a.ts",
              side: "LEFT",
              start_side: "LEFT",
              start_line: 8,
              line: 10,
              body: "A range",
            },
          ],
        },
      },
    ]);
  });

  it.each([
    [422, { message: "Unprocessable Entity", errors: ["Line could not be resolved"] }, /resolved$/],
    [422, { message: "Validation Failed", errors: [{ message: "Too long" }, {}] }, /Too long$/],
    [422, { message: "Unprocessable Entity", errors: [""] }, /Unprocessable Entity$/],
    [403, { message: "Resource protected by organization SAML" }, /SAML$/],
    [404, "<html>", /answered 404$/],
  ])("passes on why GitHub refused: %i %o", async (status, body, message) => {
    const result = await postReview("t", request, answer(status, body).fetchFn);
    expect(result).toMatchObject({ kind: "failed", message: expect.stringMatching(message) });
  });

  it.each([
    [403, { message: "You have exceeded a secondary rate limit" }, "rate_limited"],
    [429, {}, "rate_limited"],
    [401, { message: "Bad credentials" }, "unauthorized"],
  ])("tells a limit and a rejected token apart: %i", async (status, body, kind) => {
    expect(await postReview("t", request, answer(status, body).fetchFn)).toMatchObject({ kind });
  });

  it("says the review may have landed after a server error, a cut answer or a lost connection", async () => {
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    const tries = [
      answer(502, "").fetchFn,
      answer(200, "{").fetchFn,
      answer(200, {}).fetchFn,
      down,
    ];
    for (const fetchFn of tries) {
      expect(await postReview("t", request, fetchFn)).toMatchObject({ ok: false, kind: "offline" });
    }
  });
});

describe("fetchOwnReviews", () => {
  it("asks for the viewer's reviews only, and maps them", async () => {
    const node = {
      id: "R1",
      url: "u",
      state: "PENDING",
      submittedAt: null,
      body: "Sum",
      comments: { totalCount: 101, nodes: [{ body: "A" }, null] },
    };
    const nodes = [{ ...node, commit: { oid: "h1" } }, null, { ...node, id: "R2", commit: null }];
    const mapped = { url: "u", state: "PENDING", submittedAt: null, body: "Sum", comments: ["A"] };
    const { sent, fetchFn } = answer(200, {
      data: { repository: { pullRequest: { reviews: { nodes } } } },
    });
    expect(await fetchOwnReviews("t", { ref, login: "octo" }, fetchFn)).toEqual({
      ok: true,
      data: [
        { ...mapped, id: "R1", headSha: "h1", commentCount: 101 },
        { ...mapped, id: "R2", headSha: null, commentCount: 101 },
      ],
    });
    expect(sent[0]?.body).toMatchObject({ variables: { ...ref, login: "octo" } });
  });

  it("fails when the PR can't be read, or the request fails", async () => {
    const gone = answer(200, { data: { repository: null } });
    expect(await fetchOwnReviews("t", { ref, login: "octo" }, gone.fetchFn)).toMatchObject({
      kind: "failed",
    });
    const partial = answer(200, { data: { repository: null }, errors: [{ message: "No" }] });
    expect(await fetchOwnReviews("t", { ref, login: "octo" }, partial.fetchFn)).toMatchObject({
      message: "GitHub refused: No",
    });
    expect(
      await fetchOwnReviews("t", { ref, login: "octo" }, answer(401, {}).fetchFn),
    ).toMatchObject({ kind: "unauthorized" });
  });
});
