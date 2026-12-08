// One reviewer's findings into the PR's drafts. A re-run only adds: a finding that matches a draft
// folds into it and leaves the viewer's text and status alone. The rest are hidden when they match a
// discard or a GitHub thread, and become new pending drafts otherwise.
// See docs/internals/03_reviewers.md#from-findings-to-drafts.
import type {
  DraftComment,
  DraftSource,
  FilePatch,
  NewComment,
  PullRequestRef,
  ReviewerId,
  ReviewThread,
  RunSummary,
} from "@okaybox/contracts";
import type { Finding as ReviewerOutput } from "@okaybox/reviewer-core";
import {
  anchors,
  foldIntoDrafts,
  groupRun,
  hiddenBy,
  higherSeverity,
  lineHashes,
  matchIn,
  sideLines,
  type DiscardFingerprint,
  type Finding,
  type ReviewerFinding,
} from "@okaybox/shared";

/** A draft as kept on disk: what the renderer sees, plus what matching and moving read. */
export interface StoredDraft extends DraftComment {
  /** Hashes of the lines it points at, for moving it to a new diff. */
  hashes: string[];
  /** Hashes of the code around it, for its discard fingerprints. */
  anchors: string[];
}

export interface MergeInput {
  drafts: readonly StoredDraft[];
  /** One reviewer's findings, fitted to the diff by `cleanFindings`. */
  findings: readonly ReviewerOutput[];
  reviewer: ReviewerId;
  /** The reviewer's name. */
  label: string;
  run: { id: string; ref: PullRequestRef; headSha: string };
  files: readonly FilePatch[];
  threads: readonly ReviewThread[];
  discards: readonly DiscardFingerprint[];
  now: number;
  newId(): string;
}

/** A copy of `value` without `keys`. */
export function without<T extends object, K extends keyof T>(
  value: T,
  keys: readonly K[],
): Omit<T, K> {
  const copy = { ...value };
  for (const key of keys) delete copy[key];
  return copy;
}

type Counts = Omit<RunSummary, "outsideDiff" | "text">;

interface Tagged extends ReviewerFinding {
  source: DraftSource;
}

const tag = ({ reviewer, label }: MergeInput, finding: ReviewerOutput): Tagged => {
  const { file, side, line, endLine, severity, category, title, body, suggestion } = finding;
  const source: DraftSource = { reviewer, label, severity, category, title, body };
  if (suggestion !== undefined) source.suggestion = suggestion;
  const at =
    endLine === undefined ? { path: file, side, line } : { path: file, side, line, endLine };
  return { ...at, title, body, category, reviewer, source };
};

const at = (draft: StoredDraft) =>
  draft.endLine === undefined
    ? { path: draft.path, side: draft.side, line: draft.line }
    : { path: draft.path, side: draft.side, line: draft.line, endLine: draft.endLine };

/** Every wording of a draft: one per reviewer that raised it, and the viewer's text if they edited it. */
function wordings(draft: StoredDraft): Finding[] {
  const own = draft.edited ? [{ ...at(draft), title: draft.title, body: draft.body }] : [];
  return [...draft.sources.map((source) => ({ ...at(draft), ...source })), ...own];
}

/** Line number to text, per file and side of the diff, read once each. */
export function lineReader(files: readonly FilePatch[]) {
  const patches = new Map(files.map((file) => [file.path, file.patch]));
  const read = new Map<string, Map<number, string>>();
  return (path: string, side: Finding["side"]) => {
    const key = `${side} ${path}`;
    let lines = read.get(key);
    if (!lines) read.set(key, (lines = sideLines(patches.get(path) ?? "", side)));
    return lines;
  };
}

/**
 * The draft a finding folds into gains the reviewer's credit and, if higher, its severity. The
 * viewer's own comment has none until then.
 */
function fold(draft: StoredDraft, group: readonly Tagged[]): StoredDraft {
  const known = new Set(draft.sources.map((source) => source.reviewer));
  const added = group.filter((finding) => !known.has(finding.reviewer)).map((f) => f.source);
  if (added.length === 0) return draft;
  const sources = [...draft.sources, ...added];
  const severity = sources.map((s) => s.severity).reduce(higherSeverity);
  return { ...draft, sources, severity };
}

const byDiscard = (draft: StoredDraft) =>
  draft.status === "discarded" || draft.hiddenBy?.kind === "discarded";

function countFold(counts: Counts, draft: StoredDraft): void {
  if (draft.hiddenBy?.kind === "on-github") counts.onGitHub += 1;
  else if (byDiscard(draft)) counts.hiddenByDiscards += 1;
  else counts.alreadyInDrafts += 1;
}

const asThread = (thread: ReviewThread): Finding | null =>
  thread.line === null
    ? null
    : { path: thread.path, side: thread.side, line: thread.line, title: "", body: thread.body };

/** What a new draft is checked against before it's shown. */
interface Backstops {
  linesOf: ReturnType<typeof lineReader>;
  discards: readonly DiscardFingerprint[];
  /** GitHub threads on a line, with their URLs. */
  threads: { comment: Finding; url: string }[];
}

const matchesDiscard = (group: readonly Tagged[], { linesOf, discards }: Backstops) =>
  group.some((f) => hiddenBy(f, anchors(f, linesOf(f.path, f.side)), discards) !== undefined);

/**
 * Folding matches more loosely than discards do, so a draft the viewer can't see takes a finding
 * only if a discard really covers it. Otherwise another problem nearby would vanish into it.
 */
const canFold = (draft: StoredDraft, group: readonly Tagged[], backstops: Backstops) =>
  !byDiscard(draft) || matchesDiscard(group, backstops);

/** Why a new draft starts hidden, if it does: a discard first, then a GitHub thread. */
function hiddenReason({ group, lead }: Group, backstops: Backstops) {
  if (matchesDiscard(group, backstops)) return { kind: "discarded" } as const;
  const comments = backstops.threads.map((thread) => thread.comment);
  const url = backstops.threads[matchIn(lead, comments)]?.url;
  return url === undefined ? undefined : ({ kind: "on-github", url } as const);
}

/** A run's group of findings, and the one whose place and words a new draft takes. */
interface Group {
  group: readonly Tagged[];
  lead: Tagged;
}

/** The lines a finding points at. `cleanFindings` keeps only ranges inside the diff. */
export const textsAt = ({ line, endLine = line }: Finding, lines: ReadonlyMap<number, string>) =>
  Array.from({ length: endLine - line + 1 }, (_, i) => lines.get(line + i) ?? "");

function newDraft(input: MergeInput, { group, lead }: Group, backstops: Backstops) {
  const lines = backstops.linesOf(lead.path, lead.side);
  const { path, side, line, endLine } = lead;
  const draft: StoredDraft = {
    id: input.newId(),
    ref: input.run.ref,
    headSha: input.run.headSha,
    path,
    side,
    line,
    lines: textsAt(lead, lines),
    severity: group.map((f) => f.source.severity).reduce(higherSeverity),
    title: lead.title,
    body: lead.body,
    sources: group.map((f) => f.source),
    status: "pending",
    edited: false,
    runId: input.run.id,
    createdAt: input.now,
    hashes: lineHashes(lead, lines) ?? [],
    anchors: anchors(lead, lines),
  };
  if (endLine !== undefined) draft.endLine = endLine;
  // Only the lead's: another reviewer's may replace other lines.
  const { suggestion } = lead.source;
  if (suggestion !== undefined) draft.suggestion = suggestion;
  const hidden = hiddenReason({ group, lead }, backstops);
  if (hidden) {
    draft.status = "hidden";
    draft.hiddenBy = hidden;
  }
  return draft;
}

/**
 * The viewer's own comment as a pending draft on `headSha`, or null when its lines aren't all in
 * the diff on that side. Hunks never touch, so a range that leaves its hunk has a line missing.
 */
export function ownDraft(input: {
  comment: NewComment;
  ref: PullRequestRef;
  headSha: string;
  files: readonly FilePatch[];
  id: string;
  now: number;
}): StoredDraft | null {
  const { path, side, line, endLine, body } = input.comment;
  const patch = input.files.find((file) => file.path === path)?.patch;
  if (!patch || (endLine !== undefined && endLine <= line)) return null;
  const where: Finding = { path, side, line, title: "", body };
  if (endLine !== undefined) where.endLine = endLine;
  const lines = sideLines(patch, side);
  const hashes = lineHashes(where, lines);
  if (!hashes) return null;
  const draft: StoredDraft = {
    id: input.id,
    ref: input.ref,
    headSha: input.headSha,
    path,
    side,
    line,
    lines: textsAt(where, lines),
    severity: null,
    title: "",
    body,
    sources: [],
    own: true,
    status: "pending",
    edited: true,
    createdAt: input.now,
    hashes,
    anchors: anchors(where, lines),
  };
  if (endLine !== undefined) draft.endLine = endLine;
  return draft;
}

function countNew(counts: Counts, draft: StoredDraft): void {
  if (draft.hiddenBy?.kind === "discarded") counts.hiddenByDiscards += 1;
  else if (draft.hiddenBy?.kind === "on-github") counts.onGitHub += 1;
  else counts.added += 1;
}

/** Adds one reviewer's findings to the PR's drafts. Returns every draft, and what happened. */
export function mergeFindings(input: MergeInput): { drafts: StoredDraft[]; counts: Counts } {
  const counts: Counts = { added: 0, alreadyInDrafts: 0, hiddenByDiscards: 0, onGitHub: 0 };
  const groups = groupRun(input.findings.map((finding) => tag(input, finding)));
  const drafts = [...input.drafts];
  // An outdated draft's lines are on another commit, and it can't be posted: a finding on the
  // current code makes its own draft rather than vanishing into it.
  const foldable = (draft: StoredDraft) =>
    draft.outdatedOn === undefined || draft.headSha === input.run.headSha;
  const into = foldIntoDrafts(
    groups,
    drafts.map((draft) => (foldable(draft) ? wordings(draft) : [])),
  );
  const backstops: Backstops = {
    linesOf: lineReader(input.files),
    discards: input.discards,
    threads: input.threads.flatMap((thread) => {
      const comment = asThread(thread);
      return comment ? [{ comment, url: thread.url }] : [];
    }),
  };
  groups.forEach((group, i) => {
    const target = into[i] ?? null;
    const existing = target === null ? undefined : drafts[target];
    const lead = group[0];
    if (existing !== undefined && target !== null && canFold(existing, group, backstops)) {
      countFold(counts, existing);
      drafts[target] = fold(existing, group);
    } else if (lead !== undefined) {
      const draft = newDraft(input, { group, lead }, backstops);
      countNew(counts, draft);
      drafts.push(draft);
    }
  });
  return { drafts, counts };
}
