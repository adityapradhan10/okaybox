// The PR's drafts: listing them, the viewer's changes, and adding a reviewer's findings. Every
// read-and-write runs in the userData write queue, so two reviewers finishing together, or a change
// made meanwhile, never lose one another, and nothing is written after "Clear local data".
// Discarding a draft remembers its fingerprints for the repo; restoring it forgets them. Drafts
// follow the head the viewer has loaded: listing them or adding to them moves them there first.
import type {
  DesktopBridge,
  DiscardRate,
  DraftChange,
  DraftComment,
  Gist,
  GistPoint,
  PullRequestRef,
  Result,
  ReviewerId,
  RunSummary,
} from "@okaybox/contracts";
import { compareDrafts, discardRate } from "@okaybox/shared";

import type { WriteQueue } from "../data/writeQueue.ts";
import { signedOut } from "../github/failure.ts";
import type { PullRequestService } from "../pullRequest/pullRequestService.ts";
import type { DraftFiles, StoredDiscard } from "./draftFiles.ts";
import { mergeOnHead, moveDrafts, needsMove, type Head } from "./follow.ts";
import { mergeFindings, ownDraft, without, type MergeInput, type StoredDraft } from "./merge.ts";

export interface DraftDeps {
  /** One account's files. */
  files(login: string): DraftFiles;
  /** The signed-in viewer's login. */
  login(): string | null;
  inOrder: WriteQueue;
  /** The PR as the viewer has it loaded, and its diff: the head drafts move to. */
  pullRequest: Pick<PullRequestService, "get" | "diff">;
  now(): number;
  newId(): string;
  /** Tells the renderer the PR's drafts changed. */
  emit(ref: PullRequestRef): void;
}

/** Whose drafts a change goes to, and how often local data had been cleared when it was asked for. */
export interface DraftSession {
  login: string;
  cleared: number;
}

export type AddFindings = Pick<
  MergeInput,
  "findings" | "reviewer" | "label" | "run" | "files" | "threads"
> & {
  /** What the reviewer says the PR changes. It replaces the reviewer's last one; none removes it. */
  gist?: { points: GistPoint[]; diagram: string | null } | null;
};

export type DraftService = Pick<DesktopBridge["drafts"], "list" | "update" | "comment"> &
  Pick<DesktopBridge["reviewers"], "gists"> & {
    /**
     * Adds one reviewer's findings to the drafts of the account in `session`, whoever is signed in by
     * now. Null, with nothing written, when local data was cleared since.
     */
    add(
      input: AddFindings,
      session: DraftSession,
    ): Promise<Omit<RunSummary, "outsideDiff" | "text"> | null>;
    /**
     * How often the signed-in viewer discarded each reviewer's drafts, across every PR. A reviewer
     * with fewer than 10 decided drafts is left out; everyone is when signed out.
     */
    discardRates(reviewers: readonly ReviewerId[]): Promise<Record<ReviewerId, DiscardRate>>;
    /** The signed-in viewer's session; null when signed out. */
    session(): DraftSession | null;
    /** Runs `work` on the session's files in the write queue. Null when local data was cleared since. */
    inFiles<T>(of: DraftSession, work: (files: DraftFiles) => Promise<T>): Promise<T | null>;
    /** For "Clear local data": a change asked for before it is never written. */
    forget(): void;
  };

const fail = (message: string): Result<never> => ({
  ok: false,
  error: { code: "invalid_input", message },
});

const SIGNED_OUT = signedOut("Sign in to see your drafts.");
const CLEARED = fail("Local data was cleared.");
const NOT_IN_DIFF = fail("Those lines aren't in the diff. Pick lines from one hunk.");
const OUTDATED = fail(
  "The code changed since this draft, so it can't be approved. Edit or discard it.",
);

/**
 * What the renderer sees: the draft without the hashes kept for matching. Drafts saved before
 * okaybox kept their lines and reviewers' labels get empty ones, so they still show.
 */
function toComment(draft: StoredDraft): DraftComment {
  const sources = draft.sources.map((source) => ({
    ...source,
    label: source.label ?? source.reviewer,
  }));
  return { ...without(draft, ["hashes", "anchors"]), lines: draft.lines ?? [], sources };
}

/** For the order: the viewer's own comment counts as one voice, as a single reviewer's finding does. */
const ordered = ({ sources, severity, path, line }: StoredDraft) => ({
  reviewers: Math.max(sources.length, 1),
  severity,
  path,
  line,
});

/** The order drafts are listed and posted in. */
export const order = (a: StoredDraft, b: StoredDraft) => compareDrafts(ordered(a), ordered(b));

/** One fingerprint per wording of the draft: each reviewer's, and the viewer's if they edited it. */
function fingerprints(draft: StoredDraft): StoredDiscard[] {
  const { path, side, anchors, id } = draft;
  const words = draft.sources.map(({ title, body }) => ({ title, body }));
  if (draft.edited) words.push({ title: draft.title, body: draft.body });
  return words.map((wording) => ({ path, side, anchors, draftId: id, ...wording }));
}

/** The draft after `change`. Approving, discarding or restoring also brings a hidden draft back. */
function changed(draft: StoredDraft, change: DraftChange, now: number): StoredDraft {
  // The text the viewer saw and saved holds the suggestion block, or they deleted it.
  if ("body" in change) {
    return { ...without(draft, ["suggestion"]), body: change.body, edited: true };
  }
  const rest = without(draft, ["hiddenBy", "decidedAt"]);
  return change.status === "pending"
    ? { ...rest, status: "pending" }
    : { ...rest, status: change.status, decidedAt: now };
}

/** The PR's gists with the run's in place of its reviewer's last one, newest first. */
function withGist(gists: Gist[], input: AddFindings, now: number): Gist[] {
  const others = gists.filter((gist) => gist.reviewer !== input.reviewer);
  if (!input.gist) return others;
  const { run, reviewer, label } = input;
  const gist = { reviewer, label, runId: run.id, headSha: run.headSha, createdAt: now };
  return [{ ...gist, ...input.gist }, ...others];
}

/** Remembers a discarded draft for the repo, or forgets it once it isn't discarded. */
async function saveDiscards(files: DraftFiles, draft: StoredDraft, discarded: boolean) {
  const kept = (await files.discards(draft.ref)).filter((fp) => fp.draftId !== draft.id);
  await files.saveDiscards(draft.ref, discarded ? [...kept, ...fingerprints(draft)] : kept);
}

interface Change {
  ref: PullRequestRef;
  id: string;
  change: DraftChange;
}

export function createDraftService(deps: DraftDeps): DraftService {
  let cleared = 0;

  const session = (): DraftSession | null => {
    const login = deps.login();
    return login === null ? null : { login, cleared };
  };

  /** Runs `work` on the session's files in the write queue, unless local data was cleared since. */
  const queued = <T>(of: DraftSession, work: (files: DraftFiles) => Promise<T>) =>
    deps.inOrder(async () => (of.cleared === cleared ? work(deps.files(of.login)) : null));

  async function apply(files: DraftFiles, { ref, id, change }: Change) {
    const drafts = await files.drafts(ref);
    const index = drafts.findIndex((draft) => draft.id === id);
    const draft = drafts[index];
    if (draft === undefined) return fail("That draft isn't on this PR.");
    if (draft.status === "posted") return fail("A posted draft can't change.");
    if ("status" in change && change.status === "approved" && draft.outdatedOn !== undefined) {
      return OUTDATED;
    }
    const next = changed(draft, change, deps.now());
    drafts[index] = next;
    if ("status" in change) await saveDiscards(files, next, change.status === "discarded");
    await files.saveDrafts(ref, drafts);
    return { ok: true as const, value: toComment(next) };
  }

  /** The diff of the head the viewer has loaded; null when it can't be read now. */
  async function loadedHead(ref: PullRequestRef): Promise<Head | null> {
    const diff = await deps.pullRequest.diff(ref);
    return diff.ok ? diff.value : null;
  }

  /**
   * The PR's drafts, moved to the head the viewer has loaded. The diff is read outside the write
   * queue, and only when a draft isn't on that head yet. Drafts stay where they were when it can't
   * be read.
   */
  async function followed(of: DraftSession, ref: PullRequestRef) {
    const pr = await deps.pullRequest.get(ref);
    const drafts = await queued(of, (files) => files.drafts(ref));
    if (!pr.ok || drafts === null) return drafts;
    if (!drafts.some((draft) => needsMove(draft, pr.value.headSha))) return drafts;
    const head = await loadedHead(ref);
    if (head === null) return drafts;
    return queued(of, async (files) => {
      const moved = moveDrafts(await files.drafts(ref), head);
      if (moved.changed) await files.saveDrafts(ref, moved.drafts);
      return moved.drafts;
    });
  }

  return {
    async list(ref) {
      const mine = session();
      if (!mine) return SIGNED_OUT;
      const drafts = await followed(mine, ref);
      if (drafts === null) return CLEARED;
      return { ok: true, value: drafts.toSorted(order).map(toComment) };
    },

    async update(ref, id, change) {
      const mine = session();
      if (!mine) return SIGNED_OUT;
      const result = await queued(mine, (files) => apply(files, { ref, id, change }));
      if (result === null) return CLEARED;
      if (result.ok) deps.emit(ref);
      return result;
    },

    async comment(ref, comment) {
      const mine = session();
      if (!mine) return SIGNED_OUT;
      const diff = await deps.pullRequest.diff(ref);
      if (!diff.ok) return diff;
      const { headSha, files: patches } = diff.value;
      const result = await queued(mine, async (files) => {
        const draft = ownDraft({
          comment,
          ref,
          headSha,
          files: patches,
          id: deps.newId(),
          now: deps.now(),
        });
        if (!draft) return NOT_IN_DIFF;
        await files.saveDrafts(ref, [...(await files.drafts(ref)), draft]);
        return { ok: true as const, value: toComment(draft) };
      });
      if (result === null) return CLEARED;
      if (result.ok) deps.emit(ref);
      return result;
    },

    async add(input, of) {
      const head = await loadedHead(input.run.ref);
      const counts = await queued(of, async (files) => {
        const stored = await files.drafts(input.run.ref);
        const discards = await files.discards(input.run.ref);
        const drafts = head === null ? stored : moveDrafts(stored, head).drafts;
        const merging = { ...input, drafts, discards, now: deps.now(), newId: deps.newId };
        const merged = head === null ? mergeFindings(merging) : mergeOnHead(merging, head);
        await files.saveDrafts(input.run.ref, merged.drafts);
        const gists = await files.gists(input.run.ref);
        await files.saveGists(input.run.ref, withGist(gists, input, deps.now()));
        return merged.counts;
      });
      if (counts !== null) deps.emit(input.run.ref);
      return counts;
    },

    async gists(ref) {
      const mine = session();
      if (!mine) return SIGNED_OUT;
      const gists = await queued(mine, (files) => files.gists(ref));
      if (gists === null) return CLEARED;
      return { ok: true, value: gists.toSorted((a, b) => b.createdAt - a.createdAt) };
    },

    async discardRates(reviewers) {
      const mine = session();
      const drafts = mine ? await queued(mine, (files) => files.everyDraft()) : null;
      if (drafts === null) return {};
      const rates = reviewers.flatMap((id) => {
        const rate = discardRate(drafts, id);
        return rate ? [[id, rate] as const] : [];
      });
      return Object.fromEntries(rates);
    },

    session,
    inFiles: queued,

    forget() {
      cleared += 1;
    },
  };
}
