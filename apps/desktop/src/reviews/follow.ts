// Drafts follow the code, not the commit. When the viewer loads new commits, each draft moves to the
// same lines in the new diff and keeps its text and approval; if the code under it changed, it
// becomes outdated: kept with its old place and lines, its approval cleared, never posted. A run
// that started before the push finishes on its own commit, and its findings take the same step.
// See docs/internals/03_reviewers.md#matching-findings.
import type { FilePatch } from "@okaybox/contracts";
import type { Finding as ReviewerOutput } from "@okaybox/reviewer-core";
import { anchors, lineHashes, moveDraft } from "@okaybox/shared";

import {
  lineReader,
  mergeFindings,
  textsAt,
  without,
  type MergeInput,
  type StoredDraft,
} from "./merge.ts";

/** The diff of the head the viewer has loaded. */
export interface Head {
  headSha: string;
  files: readonly FilePatch[];
}

type Lines = ReturnType<typeof lineReader>;

/**
 * Whether `draft` still has to be moved to `headSha`. A posted draft stays on the commit it was
 * posted on; an outdated one is looked for once per head.
 */
export const needsMove = (draft: StoredDraft, headSha: string) =>
  draft.status !== "posted" && draft.headSha !== headSha && draft.outdatedOn !== headSha;

function outdated(draft: StoredDraft, headSha: string): StoredDraft {
  // An approval was for code that's gone.
  if (draft.status === "approved") {
    return { ...without(draft, ["decidedAt"]), status: "pending", outdatedOn: headSha };
  }
  return { ...draft, outdatedOn: headSha };
}

function moveOne(draft: StoredDraft, head: Head, linesOf: Lines): StoredDraft {
  const lines = linesOf(draft.path, draft.side);
  const to = moveDraft(draft, lines);
  if (to === null) return outdated(draft, head.headSha);
  const at = { ...without(draft, ["outdatedOn", "endLine"]), ...to };
  return { ...at, headSha: head.headSha, lines: textsAt(at, lines), anchors: anchors(at, lines) };
}

/** Every draft on `head`, moved or outdated. `changed` is false when there was nothing to do. */
export function moveDrafts(
  drafts: readonly StoredDraft[],
  head: Head,
): { drafts: StoredDraft[]; changed: boolean } {
  if (!drafts.some((draft) => needsMove(draft, head.headSha))) {
    return { drafts: [...drafts], changed: false };
  }
  const linesOf = lineReader(head.files);
  const moved = drafts.map((draft) =>
    needsMove(draft, head.headSha) ? moveOne(draft, head, linesOf) : draft,
  );
  return { drafts: moved, changed: true };
}

/** A run's findings split into those moved onto `head`, with their new lines, and those whose code changed. */
function moveFindings(input: MergeInput, head: Head) {
  const onRun = lineReader(input.files);
  const onHead = lineReader(head.files);
  const moved: ReviewerOutput[] = [];
  const stuck: ReviewerOutput[] = [];
  for (const finding of input.findings) {
    const hashes = lineHashes(finding, onRun(finding.file, finding.side)) ?? [];
    const to = moveDraft({ ...finding, hashes }, onHead(finding.file, finding.side));
    if (to === null) {
      stuck.push(finding);
    } else {
      moved.push({ ...without(finding, ["endLine"]), ...to });
    }
  }
  return { moved, stuck };
}

type Merged = ReturnType<typeof mergeFindings>;

const sum = (a: Merged["counts"], b: Merged["counts"]): Merged["counts"] => ({
  added: a.added + b.added,
  alreadyInDrafts: a.alreadyInDrafts + b.alreadyInDrafts,
  hiddenByDiscards: a.hiddenByDiscards + b.hiddenByDiscards,
  onGitHub: a.onGitHub + b.onGitHub,
});

/**
 * Adds a run's findings to drafts already on `head`. Findings from a run on an older commit move
 * first; those whose code changed fold only into drafts on the run's own commit, or become
 * outdated drafts there.
 */
export function mergeOnHead(input: MergeInput, head: Head): Merged {
  if (input.run.headSha === head.headSha) return mergeFindings(input);
  const { moved, stuck } = moveFindings(input, head);
  const first = mergeFindings({
    ...input,
    findings: moved,
    files: head.files,
    run: { ...input.run, headSha: head.headSha },
  });
  if (stuck.length === 0) return first;
  const onRun = (draft: StoredDraft) => draft.headSha === input.run.headSha;
  const kept = new Set(first.drafts.filter(onRun).map((draft) => draft.id));
  const second = mergeFindings({ ...input, findings: stuck, drafts: first.drafts.filter(onRun) });
  const drafts = second.drafts.map((draft) =>
    kept.has(draft.id) ? draft : { ...draft, outdatedOn: head.headSha },
  );
  return {
    drafts: [...first.drafts.filter((draft) => !onRun(draft)), ...drafts],
    counts: sum(first.counts, second.counts),
  };
}
