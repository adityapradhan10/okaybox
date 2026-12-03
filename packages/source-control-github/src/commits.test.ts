import { describe, expect, it } from "vitest";

import { fetchCommitMessages } from "./commits.ts";

const ref = { owner: "acme", repo: "web", number: 7 };

const commit = (oid: string, message: string) => ({ commit: { oid, message } });

const answer = (pullRequest: unknown) =>
  new Response(JSON.stringify({ data: { repository: { pullRequest } } }));

const commits = (nodes: unknown[], totalCount = nodes.length) => ({
  commits: { totalCount, nodes },
});

describe("fetchCommitMessages", () => {
  it("returns messages oldest first, trimmed, asking for the PR", async () => {
    let body = "";
    const fetchFn: typeof fetch = async (_url, init) => {
      body = String(init?.body);
      return answer(commits([commit("a", "Add retries\n"), null, commit("b", "Fix\n\nWhy.")]));
    };
    const result = await fetchCommitMessages("t", { ref, headSha: "b" }, fetchFn);
    expect(result).toEqual({
      ok: true,
      data: { messages: ["Add retries", "Fix\n\nWhy."], omitted: 0 },
    });
    expect(JSON.parse(body).variables).toEqual(ref);
  });

  it("leaves out commits pushed after the head being reviewed", async () => {
    const result = await fetchCommitMessages("t", { ref, headSha: "a" }, async () =>
      answer(commits([commit("a", "One"), commit("b", "Two")])),
    );
    expect(result).toMatchObject({ ok: true, data: { messages: ["One"] } });
  });

  it("counts older commits it didn't fetch", async () => {
    const result = await fetchCommitMessages("t", { ref, headSha: "a" }, async () =>
      answer(commits([commit("a", "One")], 130)),
    );
    expect(result).toMatchObject({ ok: true, data: { omitted: 129 } });
  });

  it("fails when the PR can't be read", async () => {
    const missing = await fetchCommitMessages("t", { ref, headSha: "a" }, async () => answer(null));
    expect(missing).toMatchObject({ ok: false, kind: "failed" });
    const denied = await fetchCommitMessages(
      "t",
      { ref, headSha: "a" },
      async () => new Response("", { status: 401 }),
    );
    expect(denied).toMatchObject({ ok: false, kind: "unauthorized" });
  });
});
