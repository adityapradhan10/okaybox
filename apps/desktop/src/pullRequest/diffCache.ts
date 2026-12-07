// The last diff of each recently opened PR, on disk under userData/cached/diffs,
// so a PR's diff opens without a network call after a restart. One file per
// viewer and PR; the commits inside say whether it still fits. Safe to delete.
// See docs/internals/05_storage-and-privacy.md.
import type { FilePatch, PullRequestDiff } from "@okaybox/contracts";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { keepNewest } from "../data/prune.ts";
import type { WriteQueue } from "../data/writeQueue.ts";

type Commits = Omit<PullRequestDiff, "files">;

export interface DiffCache {
  /** The PR's diff between exactly these commits, if it's here. */
  read(login: string, at: Commits): Promise<PullRequestDiff | null>;
  write(login: string, diff: PullRequestDiff): Promise<void>;
}

/** Bump when the stored shape changes; older files are ignored and replaced. */
const VERSION = 1;
const KEEP = 50;
/** Larger diffs are fetched again after a restart, which keeps the folder under 100 MB or so. */
const MAX_CHARACTERS = 2_000_000;

const keyOf = (login: string, { ref }: Commits) =>
  `${login} ${ref.owner}/${ref.repo}#${ref.number}`;

const isPatch = (value: unknown): value is FilePatch => {
  const file = value as Partial<FilePatch> | null;
  return typeof file?.path === "string" && (file.patch === null || typeof file.patch === "string");
};

function parse(text: string, key: string, at: Commits): PullRequestDiff | null {
  const value = JSON.parse(text) as Record<string, unknown> | null;
  if (value?.version !== VERSION || value.key !== key) return null;
  if (value.baseSha !== at.baseSha || value.headSha !== at.headSha) return null;
  const { files } = value;
  return Array.isArray(files) && files.every(isPatch) ? { ...at, files } : null;
}

export function diffCache(dir: string, inOrder: WriteQueue): DiffCache {
  // A hash, so no login or repo name can point outside the folder.
  const fileOf = (key: string) =>
    path.join(dir, `${createHash("sha256").update(key).digest("hex")}.json`);
  return {
    async read(login, at) {
      const key = keyOf(login, at);
      try {
        return parse(await readFile(fileOf(key), "utf8"), key, at);
      } catch {
        return null;
      }
    },
    write: (login, diff) =>
      inOrder(async () => {
        const { baseSha, headSha, files } = diff;
        const key = keyOf(login, diff);
        const text = JSON.stringify({ version: VERSION, key, baseSha, headSha, files });
        if (text.length > MAX_CHARACTERS) return;
        await mkdir(dir, { recursive: true, mode: 0o700 });
        // Write then rename, so a crash mid-write never leaves half a file.
        const file = fileOf(key);
        await writeFile(`${file}.tmp`, text, { mode: 0o600 });
        await rename(`${file}.tmp`, file);
        await keepNewest(dir, KEEP);
      }),
  };
}
