import { describe, expect, it } from "vitest";

import { fetchDiff, splitDiff } from "./diff.ts";

const ref = { owner: "acme", repo: "web", number: 7 };

describe("splitDiff", () => {
  it("splits a diff into each file's hunks", () => {
    const diff = [
      "diff --git a/a b.ts b/a b.ts",
      "index 1..2 100644",
      "--- a/a b.ts\t",
      "+++ b/a b.ts\t",
      "@@ -1 +1 @@ fn",
      "-old",
      "+diff --git a/x b/x",
      "@@ -9 +9 @@",
      " same",
      "diff --git a/gone.ts b/gone.ts",
      "deleted file mode 100644",
      "--- a/gone.ts",
      "+++ /dev/null",
      "@@ -1 +0,0 @@",
      "-bye",
      "",
    ].join("\n");
    expect(splitDiff(diff)).toEqual([
      {
        path: "a b.ts",
        patch: "@@ -1 +1 @@ fn\n-old\n+diff --git a/x b/x\n@@ -9 +9 @@\n same",
        tooLarge: false,
      },
      { path: "gone.ts", patch: "@@ -1 +0,0 @@\n-bye", tooLarge: false },
    ]);
  });

  it("names files that have no hunks, and keeps a rename's old path", () => {
    const diff = [
      "diff --git a/x b/y.png b/x b/y.png",
      "Binary files a/x b/y.png and b/x b/y.png differ",
      "diff --git a/old.ts b/new.ts",
      "similarity index 100%",
      "rename from old.ts",
      "rename to new.ts",
      "diff --git a/one.ts b/copy.ts",
      "copy from one.ts",
      "copy to copy.ts",
    ].join("\n");
    expect(splitDiff(diff)).toEqual([
      { path: "x b/y.png", patch: null, tooLarge: false },
      { path: "new.ts", previousPath: "old.ts", patch: null, tooLarge: false },
      { path: "copy.ts", patch: null, tooLarge: false },
    ]);
  });

  it.each([
    [String.raw`"a/caf\303\251.ts" "b/caf\303\251.ts"`, "café.ts"],
    [String.raw`"a/q\"\\n\t.ts" "b/q\"\\n\t.ts"`, 'q"\\n\t.ts'],
    [String.raw`"a/%5C100.ts" "b/%5C100.ts"`, "%5C100.ts"],
    [String.raw`"a/\377" "b/\377"`, String.raw`\377`],
  ])("reads the quoted name %s", (names, path) => {
    expect(splitDiff(`diff --git ${names}\nold mode 1`)[0]?.path).toContain(path);
  });

  it("is empty for an empty diff", () => {
    expect(splitDiff("")).toEqual([]);
  });
});

const file = (filename: string, extra: object = {}) => ({
  filename,
  status: "modified",
  changes: 2,
  patch: "@@",
  ...extra,
});

describe("fetchDiff", () => {
  it("asks for the whole diff first", async () => {
    let seen = "";
    const result = await fetchDiff("t", ref, async (url, init) => {
      seen = `${String(url)} ${new Headers(init?.headers).get("Accept")}`;
      return new Response("diff --git a/a b/a\nold mode 1\n");
    });
    expect(seen).toBe("https://api.github.com/repos/acme/web/pulls/7 application/vnd.github.diff");
    expect(result).toEqual({ ok: true, data: [{ path: "a", patch: null, tooLarge: false }] });
  });

  it("pages through the files when GitHub refuses the diff", async () => {
    const pages = [
      Array.from({ length: 100 }, (_, i) => file(`f${i}`)),
      [
        file("huge", { patch: undefined }),
        file("logo.png", { patch: undefined, changes: 0 }),
        file("new", { status: "renamed", previous_filename: "old" }),
      ],
    ];
    const urls: string[] = [];
    const result = await fetchDiff("t", ref, async (url) => {
      urls.push(String(url));
      return urls.length === 1
        ? new Response("{}", { status: 406 })
        : Response.json(pages[urls.length - 2]);
    });
    expect(urls.slice(1)).toEqual([
      "https://api.github.com/repos/acme/web/pulls/7/files?per_page=100&page=1",
      "https://api.github.com/repos/acme/web/pulls/7/files?per_page=100&page=2",
    ]);
    expect(result.ok && result.data.slice(99)).toEqual([
      { path: "f99", patch: "@@", tooLarge: false },
      { path: "huge", patch: null, tooLarge: true },
      { path: "logo.png", patch: null, tooLarge: false },
      { path: "new", previousPath: "old", patch: "@@", tooLarge: false },
    ]);
  });

  it("stops at GitHub's 3,000 files", async () => {
    let calls = 0;
    const page = Array.from({ length: 100 }, () => ({ filename: "f", status: "", changes: 0 }));
    const result = await fetchDiff("t", ref, async () => {
      calls += 1;
      return calls === 1 ? new Response("", { status: 406 }) : Response.json(page);
    });
    expect(calls).toBe(31);
    expect(result.ok && result.data.length).toBe(3000);
  });

  it.each([
    ["a rejected token", [401], "unauthorized"],
    ["a failed page", [406, 502], "failed"],
  ])("reports %s", async (_case, statuses, kind) => {
    const left = [...statuses];
    const result = await fetchDiff(
      "t",
      ref,
      async () => new Response("", { status: left.shift() ?? 500 }),
    );
    expect(result).toMatchObject({ ok: false, kind });
  });

  it("reports a network failure", async () => {
    const result = await fetchDiff("t", ref, async () => {
      throw new TypeError("fetch failed");
    });
    expect(result).toMatchObject({ ok: false, kind: "offline" });
  });
});
