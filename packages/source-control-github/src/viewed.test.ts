import { describe, expect, it } from "vitest";

import { setFileViewed } from "./viewed.ts";

const answer = (body: unknown, status = 200) => {
  const sent: Array<{ query: string; variables: Record<string, unknown> }> = [];
  const fetchFn = (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)) as (typeof sent)[number]);
    return new Response(JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { sent, fetchFn };
};

const change = { pullRequestId: "PR_kw7", path: "src/a.ts", viewed: true };

describe("setFileViewed", () => {
  it("marks a file viewed, and unmarks it", async () => {
    const { sent, fetchFn } = answer({ data: { markFileAsViewed: { clientMutationId: null } } });
    expect(await setFileViewed("tok", change, fetchFn)).toEqual({ ok: true, data: undefined });
    await setFileViewed("tok", { ...change, viewed: false }, fetchFn);
    expect(sent.map((request) => /(un)?markFileAsViewed/.exec(request.query)?.[0])).toEqual([
      "markFileAsViewed",
      "unmarkFileAsViewed",
    ]);
    expect(sent[0]?.variables).toEqual({ id: "PR_kw7", path: "src/a.ts" });
  });

  it("fails when GitHub returns an error beside the data", async () => {
    const { fetchFn } = answer({
      data: { markFileAsViewed: null },
      errors: [{ message: "Could not resolve file", path: ["markFileAsViewed"] }],
    });
    expect(await setFileViewed("tok", change, fetchFn)).toEqual({
      ok: false,
      kind: "failed",
      message: "GitHub refused: Could not resolve file",
    });
  });

  it("passes on a failed request", async () => {
    const { fetchFn } = answer({}, 401);
    expect(await setFileViewed("tok", change, fetchFn)).toMatchObject({
      ok: false,
      kind: "unauthorized",
    });
  });
});
