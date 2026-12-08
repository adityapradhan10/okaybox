import type {
  DraftComment,
  FilePatch,
  PullRequestRef,
  Result,
  ReviewThread,
} from "@okaybox/contracts";
import type { Finding } from "@okaybox/reviewer-core";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createWriteQueue } from "../data/writeQueue.ts";
import { draftFiles, type DraftFiles } from "./draftFiles.ts";
import { createDraftService, type AddFindings, type DraftService } from "./draftService.ts";
import { files, finding, HEAD, pullRequest, ref, thread } from "./fixtures.test-support.ts";
import type { Head } from "./follow.ts";

let root: string;
let disk: DraftFiles;
let service: DraftService;
let emitted: PullRequestRef[];
let login: string | null;
let clock: number;
let ids: number;
/** The head the viewer has loaded, or a failure reading its diff. */
let loaded: Head;
let diffFails: boolean;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "okaybox-drafts-"));
  login = "octo";
  disk = draftFiles(root, "octo");
  emitted = [];
  clock = 1000;
  ids = 0;
  loaded = { headSha: HEAD, files };
  diffFails = false;
  service = createDraftService({
    files: (of) => draftFiles(root, of),
    login: () => login,
    inOrder: createWriteQueue(),
    pullRequest: {
      get: async () => ({ ok: true, value: { ...pullRequest(), headSha: loaded.headSha } }),
      diff: async () =>
        diffFails
          ? OFFLINE
          : {
              ok: true,
              value: { ref: ref(), baseSha: "b".repeat(40), ...loaded, files: [...loaded.files] },
            },
    },
    now: () => clock,
    newId: () => `d${++ids}`,
    emit: (at) => emitted.push(at),
  });
});
afterEach(() => rm(root, { recursive: true, force: true }));

const OFFLINE: Result<never> = { ok: false, error: { code: "github_error", message: "Offline." } };

const session = () => {
  const now = service.session();
  if (!now) throw new Error("signed out");
  return now;
};

interface Run {
  reviewer?: string;
  findings: Finding[];
  threads?: ReviewThread[];
  at?: PullRequestRef;
  runId?: string;
  gist?: AddFindings["gist"];
}

const add = ({
  reviewer = "claude",
  findings,
  threads = [],
  at = ref(),
  runId = "r1",
  gist = null,
}: Run) =>
  service.add(
    {
      run: { id: runId, ref: at, headSha: HEAD },
      reviewer,
      label: reviewer.toUpperCase(),
      findings,
      files,
      threads,
      gist,
    },
    session(),
  );

async function gists(at = ref()) {
  const result = await service.gists(at);
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

const GIST = {
  points: [{ text: "Raises the page size.", files: ["src/list.ts"] }],
  diagram: "flowchart LR\n  a --> b",
};

describe("gists", () => {
  it("keeps each reviewer's latest, newest first, per PR, and never in the drafts", async () => {
    await add({ findings: [], gist: GIST });
    clock = 2000;
    await add({ reviewer: "codex", runId: "r2", findings: [], gist: { ...GIST, diagram: null } });
    expect(await gists()).toEqual([
      {
        reviewer: "codex",
        label: "CODEX",
        runId: "r2",
        headSha: HEAD,
        createdAt: 2000,
        ...GIST,
        diagram: null,
      },
      { reviewer: "claude", label: "CLAUDE", runId: "r1", headSha: HEAD, createdAt: 1000, ...GIST },
    ]);
    expect(await gists(ref(8))).toEqual([]);
    expect(await list()).toEqual([]);
    expect(emitted).toHaveLength(2);
  });

  it("replaces a reviewer's gist on a re-run, and drops it when the re-run gives none", async () => {
    await add({ findings: [], gist: GIST });
    await add({
      runId: "r2",
      findings: [],
      gist: { points: [{ text: "Other.", files: [] }], diagram: null },
    });
    expect((await gists()).map((gist) => [gist.runId, gist.points[0]?.text])).toEqual([
      ["r2", "Other."],
    ]);
    await add({ runId: "r3", findings: [] });
    expect(await gists()).toEqual([]);
    expect(await readdir(path.join(root, "gists", "octo"))).toEqual([]);
  });

  it("are the signed-in account's own, owner-only on disk", async () => {
    await add({ findings: [], gist: GIST });
    const folder = path.join(root, "gists", "octo");
    const [name] = await readdir(folder);
    expect(((await stat(path.join(folder, name ?? ""))).mode & 0o777).toString(8)).toBe("600");
    login = "someone";
    expect(await gists()).toEqual([]);
    login = null;
    expect(await service.gists(ref())).toMatchObject({ ok: false, error: { code: "signed_out" } });
  });

  it("are never written for a run from before local data was cleared", async () => {
    const since = session();
    service.forget();
    const run = { id: "r1", ref: ref(), headSha: HEAD };
    await service.add(
      { run, reviewer: "claude", label: "CLAUDE", findings: [], files, threads: [], gist: GIST },
      since,
    );
    expect(await readdir(path.join(root, "gists")).catch(() => [])).toEqual([]);
  });
});

async function list(at = ref()): Promise<DraftComment[]> {
  const result = await service.list(at);
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

const change = async (id: string, to: Parameters<DraftService["update"]>[2], at = ref()) =>
  service.update(at, id, to);

const LIMIT = "Page size `limit` exceeds the API maximum";

describe("adding a reviewer's findings", () => {
  it("makes each one a pending draft, new in its run, and says so", async () => {
    const counts = await add({
      findings: [finding(LIMIT, { severity: "high", suggestion: "const limit = 50;" })],
    });
    expect(counts).toEqual({ added: 1, alreadyInDrafts: 0, hiddenByDiscards: 0, onGitHub: 0 });
    const [draft] = await list();
    expect(draft).toMatchObject({
      id: "d1",
      ref: ref(),
      headSha: HEAD,
      path: "src/list.ts",
      side: "RIGHT",
      line: 2,
      lines: ["const limit = 100;"],
      severity: "high",
      title: LIMIT,
      suggestion: "const limit = 50;",
      status: "pending",
      edited: false,
      runId: "r1",
      createdAt: 1000,
    });
    expect(draft?.sources.map((s) => s.reviewer)).toEqual(["claude"]);
    expect(draft?.sources[0]?.label).toBe("CLAUDE");
    // The hashes kept for matching stay in main.
    expect(draft).not.toHaveProperty("hashes");
    expect(draft).not.toHaveProperty("anchors");
    expect(emitted).toEqual([ref()]);
  });

  it("keeps a range, and is stored per PR, readable only by the user", async () => {
    await add({ findings: [finding(LIMIT, { endLine: 3 })] });
    expect((await list())[0]).toMatchObject({
      line: 2,
      endLine: 3,
      lines: ["const limit = 100;", "const offset = limit * 2;"],
    });
    expect(await list(ref(8))).toEqual([]);
    const [name] = await readdir(path.join(root, "drafts", "octo"));
    expect((await stat(path.join(root, "drafts", "octo", name ?? ""))).mode & 0o777).toBe(0o600);
  });

  it("takes an edit as the whole text, so a deleted suggestion block stays gone", async () => {
    await add({ findings: [finding(LIMIT, { suggestion: "const limit = 50;" })] });
    await change("d1", { body: "Cap it." });
    const [draft] = await list();
    expect(draft).toMatchObject({ body: "Cap it.", edited: true });
    expect(draft).not.toHaveProperty("suggestion");
  });

  it("still lists a draft saved before okaybox kept its lines and labels", async () => {
    await add({ findings: [finding(LIMIT)] });
    const file = (await readdir(path.join(root, "drafts", "octo")))[0] ?? "";
    const at = path.join(root, "drafts", "octo", file);
    const saved = JSON.parse(await readFile(at, "utf8"));
    delete saved.drafts[0].lines;
    delete saved.drafts[0].sources[0].label;
    await writeFile(at, JSON.stringify(saved));
    expect((await list())[0]).toMatchObject({ lines: [], sources: [{ label: "claude" }] });
  });

  it("folds a re-run's match into the draft, keeping the viewer's text and status", async () => {
    await add({ findings: [finding(LIMIT)] });
    await change("d1", { body: "Please cap this at 50." });
    await change("d1", { status: "approved" });
    const counts = await add({
      reviewer: "codex",
      runId: "r2",
      findings: [
        finding("`limit` is larger than the API maximum", { severity: "critical", line: 3 }),
      ],
    });
    expect(counts).toMatchObject({ added: 0, alreadyInDrafts: 1 });
    const drafts = await list();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({
      body: "Please cap this at 50.",
      edited: true,
      status: "approved",
      severity: "critical",
      runId: "r1",
    });
    expect(drafts[0]?.sources.map((s) => s.reviewer)).toEqual(["claude", "codex"]);
  });

  it("doesn't credit a reviewer twice when it raises its own draft again", async () => {
    await add({ findings: [finding(LIMIT)] });
    await add({ runId: "r2", findings: [finding(LIMIT)] });
    const drafts = await list();
    expect(drafts).toHaveLength(1);
    expect(drafts[0]?.sources).toHaveLength(1);
  });

  it("hides a finding that repeats a GitHub thread, with the thread's link", async () => {
    const threads = [
      thread("Page size limit exceeds what the API allows"),
      thread("Unrelated", null),
    ];
    const counts = await add({ findings: [finding(LIMIT)], threads });
    expect(counts).toMatchObject({ added: 0, onGitHub: 1 });
    expect((await list())[0]).toMatchObject({
      status: "hidden",
      hiddenBy: { kind: "on-github", url: threads[0]?.url },
    });
    // A re-run folds into the hidden draft and counts it the same way.
    expect(await add({ runId: "r2", findings: [finding(LIMIT)] })).toMatchObject({ onGitHub: 1 });
  });

  it("lists agreement first, then severity", async () => {
    await add({
      findings: [
        finding("Off-by-one in `offset`", { line: 3, severity: "low" }),
        finding("Crash when `fetchAll` throws", {
          line: 5,
          severity: "critical",
          body: "Unhandled rejection.",
        }),
        finding(LIMIT),
      ],
    });
    await add({ reviewer: "codex", runId: "r2", findings: [finding(LIMIT, { severity: "low" })] });
    expect((await list()).map((d) => d.title)).toEqual([
      LIMIT,
      "Crash when `fetchAll` throws",
      "Off-by-one in `offset`",
    ]);
  });
});

describe("discarding and restoring", () => {
  it("hides the same finding on another PR in the repo, until it's restored", async () => {
    await add({ findings: [finding(LIMIT)] });
    expect((await change("d1", { status: "discarded" })).ok).toBe(true);
    expect((await list())[0]).toMatchObject({ status: "discarded", decidedAt: 1000 });

    const other = ref(8);
    const counts = await add({ at: other, findings: [finding(LIMIT)] });
    expect(counts).toMatchObject({ added: 0, hiddenByDiscards: 1 });
    expect((await list(other))[0]).toMatchObject({
      status: "hidden",
      hiddenBy: { kind: "discarded" },
    });
    // On the PR itself, a re-run folds into the discarded draft.
    expect(await add({ runId: "r2", findings: [finding(LIMIT)] })).toMatchObject({
      hiddenByDiscards: 1,
    });

    const restored = await change("d1", { status: "pending" });
    expect(restored.ok && restored.value).toMatchObject({ status: "pending" });
    expect(restored.ok && restored.value).not.toHaveProperty("decidedAt");
    expect(await disk.discards(ref())).toEqual([]);
    expect(await add({ at: ref(9), findings: [finding(LIMIT)] })).toMatchObject({ added: 1 });
  });

  it("still shows a similar problem on other code near a discarded draft", async () => {
    const lines = Array.from({ length: 12 }, (_, i) => `+const value${i} = read(${i});`);
    const patch = ["@@ -0,0 +1,12 @@", ...lines].join("\n");
    const run = { id: "r1", ref: ref(), headSha: HEAD };
    const addAt = (title: string, line: number, body: string) =>
      service.add(
        {
          run,
          reviewer: "claude",
          label: "CLAUDE",
          findings: [finding(title, { line, body })],
          files: [{ path: "src/list.ts", tooLarge: false, patch }],
          threads: [],
        },
        session(),
      );
    await addAt("Missing null check on parsed config", 2, "Crashes at startup.");
    await change("d1", { status: "discarded" });
    expect(
      await addAt("Missing null check on session cookie", 8, "Signed-out visitors get a 500."),
    ).toMatchObject({ added: 1, hiddenByDiscards: 0 });
  });

  it("remembers the viewer's own words when they edited the draft", async () => {
    await add({ findings: [finding(LIMIT)] });
    await change("d1", { body: "Cap it." });
    await change("d1", { status: "discarded" });
    expect((await disk.discards(ref())).map((fp) => fp.body)).toEqual([
      finding(LIMIT).body,
      "Cap it.",
    ]);
  });

  it("brings a hidden finding back as pending", async () => {
    await add({ findings: [finding(LIMIT)], threads: [thread("Page size limit exceeds the API")] });
    const result = await change("d1", { status: "pending" });
    expect(result.ok && result.value).toMatchObject({ status: "pending" });
    expect(result.ok && result.value).not.toHaveProperty("hiddenBy");
  });

  it("approves and takes an approval back", async () => {
    await add({ findings: [finding(LIMIT)] });
    clock = 2000;
    expect((await change("d1", { status: "approved" })).ok && (await list())[0]).toMatchObject({
      status: "approved",
      decidedAt: 2000,
    });
    await change("d1", { status: "pending" });
    expect((await list())[0]).not.toHaveProperty("decidedAt");
  });
});

describe("the viewer's own comments", () => {
  const mine = { path: "src/list.ts", side: "RIGHT", line: 2, body: "Why 100?" } as const;

  it("saves one as a pending draft of the viewer's, on the diff's head", async () => {
    const saved = await service.comment(ref(), { ...mine, endLine: 3 });
    expect(saved).toMatchObject({ ok: true, value: { id: "d1" } });
    expect(emitted).toEqual([ref()]);
    expect(await list()).toEqual([
      expect.objectContaining({
        headSha: HEAD,
        line: 2,
        endLine: 3,
        lines: ["const limit = 100;", "const offset = limit * 2;"],
        severity: null,
        title: "",
        body: "Why 100?",
        sources: [],
        own: true,
        status: "pending",
        edited: true,
      }),
    ]);
  });

  it("refuses lines the diff doesn't have, and passes on a diff it couldn't read", async () => {
    const refused = { ok: false, error: { code: "invalid_input" } };
    expect(await service.comment(ref(), { ...mine, line: 40 })).toMatchObject(refused);
    expect(await service.comment(ref(), { ...mine, path: "nope.ts" })).toMatchObject(refused);
    expect(await service.comment(ref(), { ...mine, line: 3, endLine: 2 })).toMatchObject(refused);
    diffFails = true;
    expect(await service.comment(ref(), mine)).toMatchObject({
      ok: false,
      error: { code: "github_error" },
    });
    expect(await list()).toEqual([]);
    expect(emitted).toEqual([]);
  });

  it("takes a matching finding's credit, keeping the viewer's text", async () => {
    await service.comment(ref(), {
      ...mine,
      body: "Page size `limit` exceeds the API maximum here",
    });
    const counts = await add({ findings: [finding(LIMIT, { severity: "high" })] });
    expect(counts).toMatchObject({ added: 0, alreadyInDrafts: 1 });
    expect(await list()).toEqual([
      expect.objectContaining({
        body: "Page size `limit` exceeds the API maximum here",
        own: true,
        severity: "high",
        sources: [expect.objectContaining({ reviewer: "claude" })],
      }),
    ]);
  });

  it("lists them after high and before medium", async () => {
    await add({ findings: [finding("Unrelated", { severity: "medium", line: 3 })] });
    await service.comment(ref(), mine);
    const token = finding("Token is logged", { severity: "high", line: 3, body: "Secrets leak." });
    await add({ reviewer: "codex", runId: "r2", findings: [token] });
    expect((await list()).map((draft) => draft.severity)).toEqual(["high", null, "medium"]);
  });

  it("needs a signed-in viewer", async () => {
    login = null;
    expect(await service.comment(ref(), mine)).toMatchObject({
      ok: false,
      error: { code: "signed_out" },
    });
  });
});

describe("what can't change", () => {
  it("refuses a draft that isn't on the PR, and a posted one", async () => {
    await add({ findings: [finding(LIMIT)] });
    const [draft] = await disk.drafts(ref());
    if (draft) await disk.saveDrafts(ref(), [{ ...draft, status: "posted" }]);
    emitted = [];
    expect(await change("nope", { status: "approved" })).toMatchObject({ ok: false });
    expect(await change("d1", { body: "x" })).toMatchObject({
      ok: false,
      error: { code: "invalid_input", message: "A posted draft can't change." },
    });
    expect(emitted).toEqual([]);
  });

  it("never writes over a drafts file it can't read", async () => {
    await add({ findings: [finding(LIMIT)] });
    const folder = path.join(root, "drafts", "octo");
    const [name] = await readdir(folder);
    await writeFile(path.join(folder, name ?? ""), "{ not json");
    await expect(add({ runId: "r2", findings: [finding("Another")] })).rejects.toThrow();
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, name ?? ""), JSON.stringify({ version: 99, drafts: [] }));
    await expect(service.list(ref())).rejects.toThrow("can read");
  });

  it("writes nothing for a change asked for before local data was cleared", async () => {
    const since = session();
    service.forget();
    const findings = [finding(LIMIT)];
    const run = { id: "r1", ref: ref(), headSha: HEAD };
    expect(
      await service.add(
        { run, reviewer: "claude", label: "CLAUDE", findings, files, threads: [] },
        since,
      ),
    ).toBeNull();
    expect(await list()).toEqual([]);
    expect(emitted).toEqual([]);
  });
});

describe("more than one account", () => {
  it("keeps each account's drafts and discards to itself", async () => {
    await add({ findings: [finding(LIMIT)] });
    await change("d1", { status: "discarded" });
    login = "work";
    expect(await list()).toEqual([]);
    expect(await change("d1", { status: "approved" })).toMatchObject({ ok: false });
    // The other account's discard hides nothing here.
    expect(await add({ findings: [finding(LIMIT)] })).toMatchObject({ added: 1 });
    login = "Octo"; // GitHub logins ignore case
    expect((await list()).map((draft) => draft.status)).toEqual(["discarded"]);
  });

  it("saves a run's findings to the account that started it", async () => {
    const started = session();
    login = "work";
    const run = { id: "r1", ref: ref(), headSha: HEAD };
    const findings = [finding(LIMIT)];
    await service.add(
      { run, reviewer: "claude", label: "CLAUDE", findings, files, threads: [] },
      started,
    );
    expect(await list()).toEqual([]);
    login = "octo";
    expect(await list()).toHaveLength(1);
  });

  it("needs a signed-in viewer, and never uses a login as a path", async () => {
    login = null;
    const signedOut = { ok: false, error: { code: "signed_out" } };
    expect(await service.list(ref())).toMatchObject(signedOut);
    expect(await change("d1", { status: "approved" })).toMatchObject(signedOut);
    expect(() => draftFiles(root, "../escape")).toThrow();
  });
});

describe("the discard rate", () => {
  it("counts each reviewer's decided drafts across every PR, once there are 10", async () => {
    for (const number of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
      await add({ at: ref(number), findings: [finding(LIMIT)] });
    }
    await add({ reviewer: "codex", at: ref(1), runId: "r2", findings: [finding(LIMIT)] });
    const drafts = (
      await Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => list(ref(n))))
    ).flat();
    for (const [i, draft] of drafts.entries()) {
      clock += 1;
      const status = i < 3 ? "discarded" : "approved";
      await change(draft.id, { status }, draft.ref);
    }
    // Pending drafts don't count; codex agreed on one draft, too few to say anything.
    await add({ at: ref(12), findings: [finding(LIMIT)] });
    expect(await service.discardRates(["claude", "codex"])).toEqual({
      claude: { discarded: 3, decided: 11 },
    });
    // Restoring a draft corrects the number.
    const first = drafts[0];
    if (first) await change(first.id, { status: "pending" }, first.ref);
    expect(await service.discardRates(["claude"])).toEqual({
      claude: { discarded: 2, decided: 10 },
    });
  });

  it("is empty when signed out or nothing was decided", async () => {
    expect(await service.discardRates(["claude"])).toEqual({});
    login = null;
    expect(await service.discardRates(["claude"])).toEqual({});
  });
});

const reload = (headSha: string, at: readonly FilePatch[]) => {
  loaded = { headSha, files: at };
};

const byTitle = async (title: string) => (await list()).find((draft) => draft.title === title);

describe("new commits", () => {
  const NEXT = "c".repeat(40);
  /** Two lines added on top, so line 2 is now 4; `offset` changed. */
  const pushed: FilePatch[] = [
    {
      path: "src/list.ts",
      tooLarge: false,
      patch: [
        "@@ -1,5 +1,8 @@",
        "+// Paging",
        "+",
        ' import { fetchAll } from "./api";',
        "-const limit = 10;",
        "+  const limit = 100;",
        "+const offset = limit * 3;",
        " export function run() {",
        "   return fetchAll(limit);",
        " }",
      ].join("\n"),
    },
  ];
  const OFFSET = "Off-by-one in `offset`";
  const offset = () =>
    finding(OFFSET, { line: 3, body: "The second page skips a row.", severity: "high" });

  it("stays on its commit until the viewer loads the new one", async () => {
    await add({ findings: [finding(LIMIT)] });
    diffFails = true;
    reload(NEXT, pushed);
    // The diff can't be read: nothing moves, and nothing is lost.
    expect((await list())[0]).toMatchObject({ headSha: HEAD, line: 2 });
    expect((await list())[0]).not.toHaveProperty("outdatedOn");
  });

  it("moves a range only whole", async () => {
    await add({ findings: [finding(LIMIT, { endLine: 3 })] });
    reload(NEXT, pushed);
    // Line 3 changed, so the range is outdated, though line 2 moved.
    expect(await byTitle(LIMIT)).toMatchObject({ headSha: HEAD, endLine: 3, outdatedOn: NEXT });
  });

  it("moves a single line, or outdates it, clearing the approval", async () => {
    await add({ findings: [finding(LIMIT), offset()] });
    await change("d1", { body: "Cap it at 50." });
    await change("d1", { status: "approved" });
    await change("d2", { status: "approved" });
    reload(NEXT, pushed);
    expect(await byTitle(LIMIT)).toMatchObject({
      headSha: NEXT,
      line: 4,
      lines: ["  const limit = 100;"],
      body: "Cap it at 50.",
      status: "approved",
    });
    const gone = await byTitle(OFFSET);
    expect(gone).toMatchObject({
      headSha: HEAD,
      line: 3,
      lines: ["const offset = limit * 2;"],
      status: "pending",
      outdatedOn: NEXT,
    });
    expect(gone).not.toHaveProperty("decidedAt");
    // It can still be edited or discarded, but not approved.
    expect(await change("d2", { status: "approved" })).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining("can't be approved") },
    });
    expect((await change("d2", { body: "Check the offset." })).ok).toBe(true);
    expect((await change("d2", { status: "discarded" })).ok).toBe(true);
  });

  it("comes back when the code does, and leaves posted drafts where they were posted", async () => {
    await add({ findings: [finding(LIMIT), offset()] });
    const [posted] = (await disk.drafts(ref())).filter((draft) => draft.title === LIMIT);
    const others = (await disk.drafts(ref())).filter((draft) => draft.title !== LIMIT);
    if (posted) await disk.saveDrafts(ref(), [{ ...posted, status: "posted" }, ...others]);
    reload(NEXT, pushed);
    expect(await byTitle(OFFSET)).toMatchObject({ outdatedOn: NEXT });
    reload("d".repeat(40), files);
    const back = await byTitle(OFFSET);
    expect(back).toMatchObject({ headSha: "d".repeat(40), line: 3 });
    expect(back).not.toHaveProperty("outdatedOn");
    expect(await byTitle(LIMIT)).toMatchObject({ headSha: HEAD, status: "posted" });
  });

  it("moves the findings of a run that started before the push", async () => {
    await add({ findings: [finding(LIMIT)] });
    reload(NEXT, pushed);
    const counts = await add({
      reviewer: "codex",
      runId: "r2",
      findings: [finding("`limit` is larger than the API maximum", { line: 2 }), offset()],
    });
    expect(counts).toMatchObject({ added: 1, alreadyInDrafts: 1 });
    const drafts = await list();
    expect(drafts).toHaveLength(2);
    expect(await byTitle(LIMIT)).toMatchObject({ headSha: NEXT, line: 4 });
    expect((await byTitle(LIMIT))?.sources.map((s) => s.reviewer)).toEqual(["claude", "codex"]);
    expect(await byTitle(OFFSET)).toMatchObject({ headSha: HEAD, line: 3, outdatedOn: NEXT });
    // Raised again from the old commit, it folds into its outdated draft.
    await add({ runId: "r3", findings: [offset()] });
    expect(await list()).toHaveLength(2);
  });

  it("doesn't fold a finding on the new code into an outdated draft", async () => {
    await add({ findings: [offset()] });
    reload(NEXT, pushed);
    await list();
    const run = { id: "r2", ref: ref(), headSha: NEXT };
    const counts = await service.add(
      {
        run,
        reviewer: "claude",
        label: "CLAUDE",
        findings: [{ ...offset(), line: 5 }],
        files: pushed,
        threads: [],
      },
      session(),
    );
    expect(counts).toMatchObject({ added: 1, alreadyInDrafts: 0 });
    expect((await list()).map((draft) => [draft.line, draft.outdatedOn ?? "current"])).toEqual([
      [3, NEXT],
      [5, "current"],
    ]);
  });
});
