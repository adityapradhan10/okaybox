// Posts the viewer's approved drafts and summary as one GitHub review: the only place okaybox sends
// something other people see. It sends exactly what the post sheet showed, or nothing. So that a
// review doesn't go out twice, the try is saved before it's sent, and while GitHub's answer to one is
// unknown, the next looks for it among the viewer's reviews first. When it isn't clearly there, the
// viewer decides whether it landed; nothing is sent until they do.
// See docs/internals/04_github.md#posting-a-review.
import type {
  FilePatch,
  PostReviewInput,
  PostReviewResult,
  PullRequestRef,
  Result,
} from "@okaybox/contracts";
import { draftText, isSendable, lineHashes, missingFrom } from "@okaybox/shared";
import type {
  GithubFailure,
  GraphqlResult,
  OwnReview,
  ReviewComment,
  ReviewRequest,
} from "@okaybox/source-control-github";

import { githubFailure, signedOut, type GithubAuth } from "../github/failure.ts";
import type { PullRequestService } from "../pullRequest/pullRequestService.ts";
import type { PostAttempt } from "./draftFiles.ts";
import { hashOf, landedIn, newSince } from "./lostReview.ts";
import { order, type DraftService, type DraftSession } from "./draftService.ts";
import { lineReader, without, type StoredDraft } from "./merge.ts";

export interface PostDeps {
  auth: GithubAuth;
  drafts: Pick<DraftService, "session" | "inFiles">;
  /** The PR as the viewer has it loaded, and its diff. */
  pullRequest: Pick<PullRequestService, "get" | "diff">;
  postReview(
    token: string,
    request: ReviewRequest,
  ): Promise<{ ok: true; url: string } | GithubFailure>;
  fetchOwnReviews(
    token: string,
    request: { ref: PullRequestRef; login: string },
  ): Promise<GraphqlResult<OwnReview[]>>;
  now(): number;
  /** Tells the renderer the PR's drafts changed. */
  emit(ref: PullRequestRef): void;
}

export interface PostService {
  post(input: PostReviewInput): Promise<Result<PostReviewResult>>;
  /** The viewer says the try that lost its connection landed. Nothing is sent. */
  markPosted(ref: PullRequestRef): Promise<Result<void>>;
}

const fail = (
  message: string,
  code: "invalid_input" | "github_error" = "invalid_input",
): Result<never> => ({ ok: false, error: { code, message } });

const SIGNED_OUT = signedOut("Sign in to post a review.");
const CLEARED = fail("Local data was cleared.");
const BUSY = fail("A review is already being posted on this PR.");
const RELOADED = fail("The PR was reloaded since. Check the review again, then send it.");
const CHANGED = fail("Your drafts changed since. Check the review again, then send it.");
const UNFINISHED = fail(
  "You have an unfinished review on GitHub. Finish or discard it there, then try again.",
  "github_error",
);
/** GitHub never answered, and the review isn't there, or okaybox couldn't look. */
const lost = (looked: boolean) =>
  fail(
    `The connection was lost while posting. ${
      looked ? "The review isn't on GitHub so far." : "okaybox can't tell yet if the review landed."
    } Trying again looks for it first, and asks you if it can't tell.`,
    "github_error",
  );

const toComment = (draft: StoredDraft): ReviewComment => {
  const { path, side, line, endLine } = draft;
  const body = draftText(draft);
  return endLine === undefined ? { path, side, line, body } : { path, side, line, endLine, body };
};

/** The first draft whose lines aren't in the diff as it saw them. GitHub would refuse them all. */
function misplaced(drafts: readonly StoredDraft[], files: readonly FilePatch[]) {
  const linesOf = lineReader(files);
  return drafts.find((draft) => {
    const hashes = lineHashes(draft, linesOf(draft.path, draft.side));
    return hashes === null || hashes.join() !== draft.hashes.join();
  });
}

/** The sheet showed these drafts, all of them, with this text. */
function matches(drafts: readonly StoredDraft[], shown: PostReviewInput["drafts"]): boolean {
  const texts = new Map(shown.map(({ id, text }) => [id, text]));
  return (
    texts.size === drafts.length &&
    drafts.every((draft) => texts.get(draft.id) === draftText(draft))
  );
}

const draftHash = (draft: StoredDraft) => hashOf(draftText(draft));

/**
 * A draft of a review that's on GitHub. One the viewer edited since it was sent is still theirs to
 * post, once they approve it again.
 */
function afterPost(draft: StoredDraft, hash: string, now: number): StoredDraft {
  if (draftHash(draft) !== hash) {
    return draft.status === "approved"
      ? { ...without(draft, ["decidedAt"]), status: "pending" }
      : draft;
  }
  return { ...without(draft, ["hiddenBy", "outdatedOn"]), status: "posted", decidedAt: now };
}

/** One post: what the viewer confirmed, and who they are. */
interface Post {
  input: PostReviewInput;
  mine: DraftSession;
  token: string;
}

export function createPostService(deps: PostDeps): PostService {
  /** PRs with a post on its way, per account. */
  const busy = new Set<string>();

  /**
   * Marks the drafts of a review that's on GitHub posted, then forgets the PR's tries. A draft in
   * more than one try is taken as the last one sent it.
   */
  async function settle(
    mine: DraftSession,
    ref: PullRequestRef,
    attempts: readonly PostAttempt[],
  ): Promise<boolean> {
    const sent = new Map(
      attempts.flatMap(({ drafts }) => drafts.map(({ id, hash }) => [id, hash])),
    );
    const settled = await deps.drafts.inFiles(mine, async (files) => {
      const drafts = (await files.drafts(ref)).map((draft) => {
        const hash = sent.get(draft.id);
        return hash === undefined ? draft : afterPost(draft, hash, deps.now());
      });
      if (sent.size > 0) await files.saveDrafts(ref, drafts);
      await files.saveAttempts(ref, []);
      return true;
    });
    deps.emit(ref);
    return settled !== null;
  }

  const ownReviews = ({ input, mine, token }: Post) =>
    deps.fetchOwnReviews(token, { ref: input.ref, login: mine.login });

  /** The approved drafts to send, once they match the sheet and the diff. */
  async function ready({ input, mine }: Post): Promise<Result<StoredDraft[]>> {
    const { ref, headSha } = input;
    const pr = await deps.pullRequest.get(ref);
    if (!pr.ok) return pr;
    if (pr.value.headSha !== headSha) return RELOADED;
    const all = await deps.drafts.inFiles(mine, (files) => files.drafts(ref));
    if (all === null) return CLEARED;
    const drafts = all.filter((draft) => isSendable(draft, headSha)).toSorted(order);
    if (!matches(drafts, input.drafts)) return CHANGED;
    const missing = missingFrom({ ...input, drafts: drafts.length });
    if (missing) return fail(missing);
    return drafts.length === 0 ? { ok: true, value: [] } : inDiff(ref, headSha, drafts);
  }

  async function inDiff(
    ref: PullRequestRef,
    headSha: string,
    drafts: StoredDraft[],
  ): Promise<Result<StoredDraft[]>> {
    const diff = await deps.pullRequest.diff(ref);
    if (!diff.ok) return diff;
    if (diff.value.headSha !== headSha) return RELOADED;
    const off = misplaced(drafts, diff.value.files);
    if (!off) return { ok: true, value: drafts };
    return fail(`${off.path}:${off.line} isn't in the diff. Discard that draft, then try again.`);
  }

  /**
   * Saves the try in place of any earlier ones, which the viewer said aren't on GitHub, sends it,
   * and finds out what became of it. `before` is the viewer's reviews on the PR.
   */
  async function send(post: Post, drafts: StoredDraft[], before: string[]) {
    const { input, mine, token } = post;
    const { ref, event, headSha } = input;
    const summary = input.summary.trim();
    const sent = drafts.map((draft) => ({ id: draft.id, hash: draftHash(draft) }));
    const attempt: PostAttempt = { event, headSha, drafts: sent, summary: hashOf(summary), before };
    const save = (attempts: PostAttempt[]) =>
      deps.drafts.inFiles(mine, async (files) => {
        await files.saveAttempts(ref, attempts);
        return true;
      });
    if ((await save([attempt])) === null) return CLEARED;
    if (deps.auth.login() !== mine.login) {
      await save([]);
      return SIGNED_OUT;
    }
    const comments = drafts.map(toComment);
    const result = await deps.postReview(token, { ref, event, summary, headSha, comments });
    if (result.ok) return done(post, attempt, { url: result.url, earlier: false });
    if (result.kind === "offline") return afterLoss(post, attempt);
    await save([]);
    return githubFailure(deps.auth, mine.login, result);
  }

  async function done(
    { input, mine }: Post,
    attempt: PostAttempt,
    { url, earlier }: { url: string; earlier: boolean },
  ): Promise<Result<PostReviewResult>> {
    await settle(mine, input.ref, [attempt]);
    return { ok: true, value: { kind: "posted", url, earlier } };
  }

  /** GitHub's answer never came. The try stays saved unless the review is there already. */
  async function afterLoss(post: Post, attempt: PostAttempt): Promise<Result<PostReviewResult>> {
    const reviews = await ownReviews(post);
    const landed = reviews.ok ? landedIn(reviews.data, attempt) : undefined;
    return landed ? done(post, attempt, { url: landed.url, earlier: false }) : lost(reviews.ok);
  }

  async function run(post: Post): Promise<Result<PostReviewResult>> {
    const { input, mine } = post;
    const open = await deps.drafts.inFiles(mine, (files) => files.attempts(input.ref));
    if (open === null) return CLEARED;
    const reviews = await ownReviews(post);
    if (!reviews.ok) {
      const message = `Nothing was sent. ${reviews.message}`;
      return githubFailure(deps.auth, mine.login, { ...reviews, message });
    }
    for (const last of open) {
      const landed = landedIn(reviews.data, last);
      if (landed) return done(post, last, { url: landed.url, earlier: true });
    }
    // Only the viewer can tell whether the lost one is there.
    if (open.length > 0 && !input.sendAgain) {
      return { ok: true, value: { kind: "unsure", reviews: newSince(reviews.data, open) } };
    }
    if (reviews.data.some(({ state }) => state === "PENDING")) return UNFINISHED;
    const drafts = await ready(post);
    if (!drafts.ok) return drafts;
    return send(
      post,
      drafts.value,
      reviews.data.map(({ id }) => id),
    );
  }

  /** Runs `work` unless a post on the PR is on its way already. */
  async function alone<T>(
    mine: DraftSession,
    { owner, repo, number }: PullRequestRef,
    work: () => Promise<Result<T>>,
  ): Promise<Result<T>> {
    const key = `${mine.login} ${owner}/${repo}#${number}`.toLowerCase();
    if (busy.has(key)) return BUSY;
    busy.add(key);
    try {
      return await work();
    } finally {
      busy.delete(key);
    }
  }

  async function markPosted(mine: DraftSession, ref: PullRequestRef): Promise<Result<void>> {
    const open = await deps.drafts.inFiles(mine, (files) => files.attempts(ref));
    if (open === null) return CLEARED;
    if (open.length > 0 && !(await settle(mine, ref, open))) return CLEARED;
    return { ok: true, value: undefined };
  }

  return {
    post(input) {
      const mine = deps.drafts.session();
      const token = deps.auth.token();
      if (!mine || !token) return Promise.resolve(SIGNED_OUT);
      return alone(mine, input.ref, () => run({ input, mine, token }));
    },
    markPosted(ref) {
      const mine = deps.drafts.session();
      if (!mine) return Promise.resolve(SIGNED_OUT);
      return alone(mine, ref, () => markPosted(mine, ref));
    },
  };
}
