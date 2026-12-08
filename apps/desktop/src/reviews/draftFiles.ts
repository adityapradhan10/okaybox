// Drafts on disk, one file per PR under userData/drafts, and discarded-draft fingerprints, one file
// per repo under userData/discarded, each in a folder per GitHub account, so one account never sees
// or posts what another approved. These are the viewer's own state, not a cache: a file that
// can't be read stops the change rather than being written over. Posted drafts stay, so the
// discard rate can be worked out from them. A review being posted is kept under userData/posting
// until GitHub's answer is known, and each reviewer's latest gist of a PR under userData/gists.
// See docs/internals/05_storage-and-privacy.md.
import type { Gist, PullRequestRef, ReviewEvent } from "@okaybox/contracts";
import type { DiscardFingerprint } from "@okaybox/shared";
import { isGitHubLogin } from "@okaybox/source-control-github";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import type { StoredDraft } from "./merge.ts";

/** A discard fingerprint, with the draft it came from so restoring the draft can forget it. */
export interface StoredDiscard extends DiscardFingerprint {
  draftId: string;
}

/**
 * A review that may be on GitHub: saved before it's sent, and dropped once GitHub's answer is known.
 * One that's still here after a lost connection or a crash is looked for before anything is sent,
 * and the viewer is asked when it can't be found.
 */
export interface PostAttempt {
  event: ReviewEvent;
  headSha: string;
  /** The drafts in it, with a hash of the text sent, to tell an edit made since and to find it. */
  drafts: { id: string; hash: string }[];
  /** A hash of the summary sent, to find it. Tries saved before okaybox kept it have none. */
  summary?: string;
  /** The ids of the viewer's reviews on the PR before it was sent, so it can't be one of those. */
  before: string[];
}

export interface DraftFiles {
  drafts(ref: PullRequestRef): Promise<StoredDraft[]>;
  saveDrafts(ref: PullRequestRef, drafts: StoredDraft[]): Promise<void>;
  /** The account's drafts on every PR, for the discard rate. */
  everyDraft(): Promise<StoredDraft[]>;
  /** The repo's discards, from every PR in it. */
  discards(ref: PullRequestRef): Promise<StoredDiscard[]>;
  saveDiscards(ref: PullRequestRef, discards: StoredDiscard[]): Promise<void>;
  /** Every try whose answer isn't known, oldest first. */
  attempts(ref: PullRequestRef): Promise<PostAttempt[]>;
  saveAttempts(ref: PullRequestRef, attempts: PostAttempt[]): Promise<void>;
  /** Each reviewer's latest gist of the PR. */
  gists(ref: PullRequestRef): Promise<Gist[]>;
  saveGists(ref: PullRequestRef, gists: Gist[]): Promise<void>;
}

/** Bump when the stored shape changes, and read the older one. */
const VERSION = 1;

const repoKey = (ref: PullRequestRef) => `${ref.owner}/${ref.repo}`.toLowerCase();

/** Names are hashed, so no ref can point outside the folder. */
const nameOf = (key: string) => `${createHash("sha256").update(key).digest("hex")}.json`;

const prFile = (dir: string, ref: PullRequestRef) =>
  path.join(dir, nameOf(`${repoKey(ref)}#${ref.number}`));

const ENOENT = (error: unknown) => (error as NodeJS.ErrnoException | null)?.code === "ENOENT";

async function readList<T>(file: string, field: string): Promise<T[]> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    if (ENOENT(error)) return [];
    throw error;
  }
  const value = JSON.parse(text) as Record<string, unknown> | null;
  const list = value?.[field];
  if (value?.version !== VERSION || !Array.isArray(list)) {
    throw new Error(`${path.basename(file)} isn't a file this version of okaybox can read.`);
  }
  return list as T[];
}

/** Every JSON file in `dir`, or none when it doesn't exist. */
async function jsonFiles(dir: string): Promise<string[]> {
  try {
    const names = await readdir(dir);
    return names.filter((name) => name.endsWith(".json")).map((name) => path.join(dir, name));
  } catch (error) {
    if (ENOENT(error)) return [];
    throw error;
  }
}

/** Write then rename, so a crash mid-write never leaves half a file. */
async function writeList(file: string, field: string, list: unknown[]): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(`${file}.tmp`, JSON.stringify({ version: VERSION, [field]: list }), {
    mode: 0o600,
  });
  await rename(`${file}.tmp`, file);
}

/** One account's files in `userData`'s drafts and discarded folders. Use only inside the write queue. */
export function draftFiles(userData: string, login: string): DraftFiles {
  if (!isGitHubLogin(login)) throw new Error("Expected a GitHub login.");
  const account = login.toLowerCase();
  const draftDir = path.join(userData, "drafts", account);
  const draftFile = (ref: PullRequestRef) => prFile(draftDir, ref);
  const attemptFile = (ref: PullRequestRef) => prFile(path.join(userData, "posting", account), ref);
  const gistFile = (ref: PullRequestRef) => prFile(path.join(userData, "gists", account), ref);
  const discardFile = (ref: PullRequestRef) =>
    path.join(userData, "discarded", account, nameOf(repoKey(ref)));
  return {
    drafts: (ref) => readList(draftFile(ref), "drafts"),
    saveDrafts: (ref, drafts) => writeList(draftFile(ref), "drafts", drafts),
    async everyDraft() {
      const files = await jsonFiles(draftDir);
      const lists = await Promise.all(files.map((file) => readList<StoredDraft>(file, "drafts")));
      return lists.flat();
    },
    discards: (ref) => readList(discardFile(ref), "discards"),
    saveDiscards: (ref, discards) => writeList(discardFile(ref), "discards", discards),
    attempts: (ref) => readList(attemptFile(ref), "attempts"),
    saveAttempts: (ref, attempts) =>
      attempts.length > 0
        ? writeList(attemptFile(ref), "attempts", attempts)
        : rm(attemptFile(ref), { force: true }),
    gists: (ref) => readList(gistFile(ref), "gists"),
    saveGists: (ref, gists) =>
      gists.length > 0
        ? writeList(gistFile(ref), "gists", gists)
        : rm(gistFile(ref), { force: true }),
  };
}
