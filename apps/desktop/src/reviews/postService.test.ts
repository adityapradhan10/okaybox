import type { PostReviewInput, PullRequestDiff, Result } from "@okaybox/contracts";
import type {
  GithubFailure,
  GraphqlResult,
  OwnReview,
  ReviewRequest,
} from "@okaybox/source-control-github";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createWriteQueue } from "../data/writeQueue.ts";
import { draftFiles, type DraftFiles } from "./draftFiles.ts";
import { createDraftService, type DraftService } from "./draftService.ts";
import { files, finding, HEAD, pullRequest, ref } from "./fixtures.test-support.ts";
import { createPostService, type PostService } from "./postService.ts";

const URL = "https://github.com/acme/web/pull/7#pullrequestreview-1";
const OFFLINE: GithubFailure = { ok: false, kind: "offline", message: "fetch failed" };
const SMALL = "Page size `limit` exceeds the API maximum";
const OTHER = "The `offset` skips the first page of results";

let root: string;
let disk: DraftFiles;
let login: string | null;
let headSha: string;
let diffFiles: PullRequestDiff["files"];
let drafts: DraftService;
let posting: PostService;
/** The viewer's reviews on GitHub. */
let onGitHub: OwnReview[];
let emit: ReturnType<typeof vi.fn<(at: unknown) => void>>;
const rejectToken = vi.fn(async () => undefined);
const postReview =
  vi.fn<
    (token: string, request: ReviewRequest) => Promise<{ ok: true; url: string } | GithubFailure>
  >();
const fetchOwnReviews = vi.fn<() => Promise<GraphqlResult<OwnReview[]>>>();

/** A review on GitHub; by default the one `sheet()` sends. */
const review = (id: string, change: Partial<OwnReview> = {}): OwnReview => ({
  id,
  url: URL,
  state: "COMMENTED",
  headSha: HEAD,
  submittedAt: "2026-12-08T10:00:00Z",
  body: "",
  comments: [TEXT],
  commentCount: 1,
  ...change,
});

/** A fresh start of the app on the same files. */
function start() {
  const pr = {
    get: async () => ({ ok: true as const, value: { ...pullRequest(), headSha } }),
    diff: async () => ({
      ok: true as const,
      value: { ref: ref(), baseSha: "b", headSha, files: diffFiles },
    }),
  };
  let ids = 0;
  drafts = createDraftService({
    files: (of) => draftFiles(root, of),
    login: () => login,
    inOrder: createWriteQueue(),
    pullRequest: pr,
    now: () => 1000,
    newId: () => `d${++ids}`,
    emit: () => undefined,
  });
  posting = createPostService({
    auth: { login: () => login, token: () => (login ? "t" : null), rejectToken },
    drafts,
    pullRequest: pr,
    postReview,
    fetchOwnReviews,
    now: () => 5000,
    emit,
  });
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "okaybox-post-"));
  disk = draftFiles(root, "octo");
  login = "octo";
  headSha = HEAD;
  diffFiles = files;
  onGitHub = [];
  emit = vi.fn();
  postReview.mockReset().mockResolvedValue({ ok: true, url: URL });
  fetchOwnReviews.mockReset().mockImplementation(async () => ({ ok: true, data: onGitHub }));
  rejectToken.mockClear();
  start();
  const session = drafts.session();
  if (!session) throw new Error("signed out");
  await drafts.add(
    {
      run: { id: "r1", ref: ref(), headSha: HEAD },
      reviewer: "claude",
      label: "Claude",
      findings: [
        finding(SMALL, { suggestion: "const limit = 50;" }),
        finding(OTHER, { line: 3, body: "Starts too far in." }),
      ],
      files,
      threads: [],
    },
    session,
  );
  await drafts.update(ref(), "d1", { status: "approved" });
});
afterEach(() => rm(root, { recursive: true, force: true }));

const TEXT = `${SMALL}. The page size is now ten times larger than the API allows.\n\n\`\`\`suggestion\nconst limit = 50;\n\`\`\``;

const sheet = (change: Partial<PostReviewInput> = {}): PostReviewInput => ({
  ref: ref(),
  event: "COMMENT",
  summary: "",
  headSha: HEAD,
  drafts: [{ id: "d1", text: TEXT }],
  ...change,
});

const statuses = async () => (await disk.drafts(ref())).map(({ status }) => status);

const messageOf = (result: Result<unknown>) => (result.ok ? "" : result.error.message);

describe("posting a review", () => {
  it("sends the approved drafts and the summary once, and marks only those drafts posted", async () => {
    const result = await posting.post(sheet({ summary: " Nice \n" }));
    expect(result).toEqual({ ok: true, value: { kind: "posted", url: URL, earlier: false } });
    expect(postReview).toHaveBeenCalledExactlyOnceWith("t", {
      ref: ref(),
      event: "COMMENT",
      summary: "Nice",
      headSha: HEAD,
      comments: [{ path: "src/list.ts", side: "RIGHT", line: 2, body: TEXT }],
    });
    expect(await statuses()).toEqual(["posted", "pending"]);
    expect((await disk.drafts(ref()))[0]?.decidedAt).toBe(5000);
    expect(await disk.attempts(ref())).toEqual([]);
    expect(emit).toHaveBeenCalledExactlyOnceWith(ref());
  });

  it("keeps a range, and approves with no drafts at all", async () => {
    const lines = { path: "src/list.ts", side: "RIGHT", line: 2, endLine: 3 } as const;
    await drafts.comment(ref(), { ...lines, body: "Both" });
    await drafts.update(ref(), "d1", { status: "pending" });
    expect((await posting.post(sheet({ event: "APPROVE", drafts: [] }))).ok).toBe(true);
    expect(postReview.mock.lastCall?.[1]).toMatchObject({ event: "APPROVE", comments: [] });
    await drafts.update(ref(), "d3", { status: "approved" });
    await posting.post(sheet({ drafts: [{ id: "d3", text: "Both" }] }));
    expect(postReview.mock.lastCall?.[1].comments).toEqual([{ ...lines, body: "Both" }]);
  });

  it.each([
    ["a draft approved since", { drafts: [] }, /drafts changed/],
    ["text edited since", { drafts: [{ id: "d1", text: "Other" }] }, /drafts changed/],
    ["a pending draft", { drafts: [...sheet().drafts, { id: "d2", text: "x" }] }, /changed/],
    ["another commit", { headSha: "c".repeat(40) }, /reloaded/],
    ["no summary to a request for changes", { event: "REQUEST_CHANGES" as const }, /summary/],
  ])("sends nothing for %s", async (_case, change, message) => {
    expect(messageOf(await posting.post(sheet(change)))).toMatch(message);
    expect(postReview).not.toHaveBeenCalled();
    expect(await statuses()).toEqual(["approved", "pending"]);
  });

  it("sends nothing when a draft's lines aren't in the diff as it saw them", async () => {
    diffFiles = files.map((file) => ({ ...file, patch: "@@ -1 +1 @@\n-a\n+b" }));
    expect(messageOf(await posting.post(sheet()))).toMatch(/src\/list\.ts:2 isn't in the diff/);
    expect(postReview).not.toHaveBeenCalled();
  });

  it("leaves an unfinished review on GitHub alone", async () => {
    onGitHub = [review("R1", { state: "PENDING" })];
    expect(messageOf(await posting.post(sheet()))).toMatch(/unfinished review/);
    expect(postReview).not.toHaveBeenCalled();
  });

  it("keeps every draft when GitHub refuses, and drops the try", async () => {
    postReview.mockResolvedValue({ ok: false, kind: "failed", message: "Refused: locked" });
    expect(messageOf(await posting.post(sheet()))).toBe("Refused: locked");
    expect(await statuses()).toEqual(["approved", "pending"]);
    expect(await disk.attempts(ref())).toEqual([]);
    postReview.mockResolvedValue({ ok: false, kind: "unauthorized", message: "" });
    expect(await posting.post(sheet())).toMatchObject({ error: { code: "signed_out" } });
    expect(rejectToken).toHaveBeenCalledOnce();
  });

  it("posts once when asked twice at the same time", async () => {
    const [first, second] = await Promise.all([posting.post(sheet()), posting.post(sheet())]);
    expect(first.ok).toBe(true);
    expect(messageOf(second)).toMatch(/already being posted/);
    expect(postReview).toHaveBeenCalledOnce();
  });

  it("sends nothing once the viewer signed out or cleared local data", async () => {
    fetchOwnReviews.mockImplementationOnce(async () => {
      login = null;
      return { ok: true, data: [] };
    });
    expect(await posting.post(sheet())).toMatchObject({ error: { code: "signed_out" } });
    expect(await disk.attempts(ref())).toEqual([]);
    expect(await posting.post(sheet())).toMatchObject({ error: { code: "signed_out" } });
    login = "octo";
    fetchOwnReviews.mockImplementationOnce(async () => {
      drafts.forget();
      return { ok: true, data: [] };
    });
    expect(messageOf(await posting.post(sheet()))).toMatch(/cleared/);
    expect(postReview).not.toHaveBeenCalled();
  });
});

const lose = () => postReview.mockResolvedValueOnce(OFFLINE);

describe("after a lost connection", () => {
  it("finds the review that landed anyway", async () => {
    onGitHub = [review("R0")];
    postReview.mockImplementation(async () => {
      onGitHub = [review("R0"), review("R1", { url: "landed" })];
      return OFFLINE;
    });
    expect(await posting.post(sheet())).toEqual({
      ok: true,
      value: { kind: "posted", url: "landed", earlier: false },
    });
    expect(await statuses()).toEqual(["posted", "pending"]);
  });

  it("looks for it before a retry, even after a restart and a force push, and doesn't send again", async () => {
    postReview.mockImplementation(async () => {
      fetchOwnReviews.mockResolvedValueOnce(OFFLINE);
      return OFFLINE;
    });
    expect(messageOf(await posting.post(sheet({ summary: "Sum " })))).toMatch(/can't tell yet/);
    expect(await statuses()).toEqual(["approved", "pending"]);
    onGitHub = [review("R1", { state: "DISMISSED", headSha: null, body: "Sum" })];
    start();
    const result = await posting.post(sheet({ summary: "Changed since" }));
    expect(result).toEqual({ ok: true, value: { kind: "posted", url: URL, earlier: true } });
    expect(postReview).toHaveBeenCalledOnce();
    expect(await statuses()).toEqual(["posted", "pending"]);
  });

  it("asks instead of sending when no review is clearly the lost one", async () => {
    const others = [
      review("R1", { headSha: "c" }),
      review("R2", { state: "APPROVED", submittedAt: null }),
      // One of its comments was deleted on github.com.
      review("R3", { comments: [], commentCount: 0 }),
      // Like it, but not the same words.
      review("R4", { comments: ["Something else"] }),
      review("R5", { body: "Another summary" }),
      review("R6", { state: "PENDING" }),
    ];
    postReview.mockImplementationOnce(async () => {
      onGitHub = others;
      return OFFLINE;
    });
    expect(messageOf(await posting.post(sheet()))).toMatch(/isn't on GitHub so far.*asks you/);
    const result = await posting.post(sheet());
    expect(result).toMatchObject({ ok: true, value: { kind: "unsure" } });
    const asked = result.ok && result.value.kind === "unsure" ? result.value.reviews : [];
    expect(asked).toHaveLength(5);
    expect(asked[1]).toEqual({ url: URL, state: "APPROVED", submittedAt: null, comments: 1 });
    expect(postReview).toHaveBeenCalledOnce();
    expect(await disk.attempts(ref())).toHaveLength(1);
    expect(await statuses()).toEqual(["approved", "pending"]);
  });

  it("asks before it reports an unfinished review, and after a failed look sends nothing", async () => {
    lose();
    await posting.post(sheet());
    onGitHub = [review("R1", { state: "PENDING" })];
    expect(await posting.post(sheet())).toMatchObject({ value: { kind: "unsure", reviews: [] } });
    fetchOwnReviews.mockResolvedValueOnce(OFFLINE);
    expect(messageOf(await posting.post(sheet({ sendAgain: true })))).toMatch(/^Nothing was sent/);
    expect(postReview).toHaveBeenCalledOnce();
  });

  it("sends again when the viewer says so, in place of the lost try", async () => {
    lose();
    await posting.post(sheet());
    onGitHub = [review("R1", { body: "Other" })];
    postReview.mockResolvedValueOnce({ ok: false, kind: "failed", message: "Limited" });
    expect(messageOf(await posting.post(sheet({ sendAgain: true })))).toBe("Limited");
    expect(await disk.attempts(ref())).toEqual([]);
    lose();
    await posting.post(sheet({ summary: "Hi" }));
    const [saved] = await disk.attempts(ref());
    expect(saved?.before).toEqual(["R1"]);
    expect((await posting.post(sheet({ sendAgain: true }))).ok).toBe(true);
    expect(postReview).toHaveBeenCalledTimes(4);
    expect(await statuses()).toEqual(["posted", "pending"]);
    expect(await disk.attempts(ref())).toEqual([]);
  });

  it("asks about a try saved before okaybox kept its summary", async () => {
    const old = { event: "COMMENT" as const, headSha: HEAD, drafts: [], before: [] };
    await disk.saveAttempts(ref(), [old]);
    onGitHub = [review("R1", { comments: [], commentCount: 0 })];
    expect(await posting.post(sheet())).toMatchObject({ value: { kind: "unsure" } });
  });

  it("keeps an edit made since, to approve again", async () => {
    lose();
    await posting.post(sheet());
    await drafts.update(ref(), "d1", { body: "Better" });
    onGitHub = [review("R1")];
    const edited = sheet({ drafts: [{ id: "d1", text: "Better" }] });
    expect(await posting.post(edited)).toMatchObject({ value: { earlier: true } });
    expect((await disk.drafts(ref()))[0]).toMatchObject({ status: "pending", body: "Better" });
    expect(postReview).toHaveBeenCalledOnce();
  });
});

describe("marking a lost try posted", () => {
  it("marks its drafts posted and forgets it, sending nothing", async () => {
    lose();
    await posting.post(sheet());
    emit.mockClear();
    expect(await posting.markPosted(ref())).toEqual({ ok: true, value: undefined });
    expect(await statuses()).toEqual(["posted", "pending"]);
    expect(await disk.attempts(ref())).toEqual([]);
    expect(emit).toHaveBeenCalledExactlyOnceWith(ref());
    expect(postReview).toHaveBeenCalledOnce();
  });

  it("keeps an edit made since, and does nothing when there's no try", async () => {
    expect((await posting.markPosted(ref())).ok).toBe(true);
    expect(await statuses()).toEqual(["approved", "pending"]);
    lose();
    await posting.post(sheet());
    await drafts.update(ref(), "d1", { body: "Better" });
    await posting.markPosted(ref());
    expect((await disk.drafts(ref()))[0]).toMatchObject({ status: "pending", body: "Better" });
  });

  it("needs a signed-in viewer and no post on its way", async () => {
    login = null;
    expect(await posting.markPosted(ref())).toMatchObject({ error: { code: "signed_out" } });
    login = "octo";
    lose();
    await posting.post(sheet());
    const looked = Promise.withResolvers<GraphqlResult<OwnReview[]>>();
    fetchOwnReviews.mockReturnValueOnce(looked.promise);
    const asking = posting.post(sheet());
    expect(messageOf(await posting.markPosted(ref()))).toMatch(/already being posted/);
    looked.resolve({ ok: true, data: [] });
    expect(await asking).toMatchObject({ value: { kind: "unsure" } });
  });
});
