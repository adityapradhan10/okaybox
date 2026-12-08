// Which files a reviewer sees the diff of, decided before the run so the picker can say
// "Reviews 42 of 61 files". See docs/internals/03_reviewers.md#input.
import type { CoveredFile, FilePatch, ReviewCoverage, SkipReason } from "@okaybox/contracts";
import { parseHunks, type DiffLine } from "@okaybox/shared";

/** About 50,000 tokens of diff, at roughly 4 characters a token. */
const DIFF_BUDGET_CHARS = 200_000;
/** Files with more changed lines than this are collapsed in the diff view and left out here. */
const MAX_CHANGED_LINES = 5_000;

export type { SkipReason };
export type FileCoverage = CoveredFile;
export type SkippedFile = ReviewCoverage["skipped"][number];
export type Coverage = ReviewCoverage;

const LOCKFILE =
  /(^|\/)(pnpm-lock\.yaml|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|bun\.lockb?|Cargo\.lock|Gemfile\.lock|poetry\.lock|uv\.lock|Pipfile\.lock|composer\.lock|go\.sum|flake\.lock|Package\.resolved|Podfile\.lock|pubspec\.lock|mix\.lock|packages\.lock\.json|gradle\.lockfile)$/;
const GENERATED_PATH =
  /(^|\/)(dist|vendor|node_modules)\/|\.min\.(js|css)$|\.map$|\.d\.ts$|\.svg$/i;
/** Deleted files have a single hunk ending at `+0,0`. */
const DELETED = /^@@ -\S+ \+0,0 @@/;
const TEST = /(^|\/)(tests?|__tests__|spec)\/|[._](test|spec)\.[^/]+$|(^|\/)test_[^/]+\.py$/;
const DOCS_OR_CONFIG =
  /\.(md|mdx|rst|txt|adoc|json|jsonc|ya?ml|toml|ini|cfg|conf|xml|csv|lock)$|(^|\/)(docs?|\.github)\/|(^|\/)\.[^/]+$/i;

/** A `@generated` marker in the file's first 10 lines. */
function hasGeneratedMarker(lines: DiffLine[]): boolean {
  return lines.some(
    (line) => line.newLine !== null && line.newLine <= 10 && line.text.includes("@generated"),
  );
}

/** Source first, then tests, then docs and config. */
function rank(path: string): number {
  if (TEST.test(path)) return 1;
  return DOCS_OR_CONFIG.test(path) ? 2 : 0;
}

function sign(line: DiffLine): string {
  if (line.kind === "added") return `R${line.newLine} +`;
  if (line.kind === "deleted") return `L${line.oldLine} -`;
  return `R${line.newLine}  `;
}

interface Candidate extends FileCoverage {
  /** The file's diff as the reviewer sees it, every line numbered on the side to comment on. */
  text: string;
  skip?: SkipReason;
}

function heading(file: FilePatch): string {
  const renamed = file.previousPath === undefined ? "" : ` (renamed from ${file.previousPath})`;
  return `### ${file.path}${renamed}`;
}

function leftOutOnSight(file: FilePatch): SkipReason | undefined {
  if (file.tooLarge) return "too-large";
  if (LOCKFILE.test(file.path)) return "lockfile";
  if (GENERATED_PATH.test(file.path)) return "generated";
  if (file.patch === null) return "no-diff";
  return DELETED.test(file.patch) ? "deleted" : undefined;
}

function candidate(file: FilePatch): Candidate {
  const hunks = parseHunks(file.patch ?? "");
  const lines = hunks.flatMap((hunk) => hunk.lines);
  const additions = lines.filter((line) => line.kind === "added").length;
  const deletions = lines.filter((line) => line.kind === "deleted").length;
  const body = hunks.flatMap((hunk) => [
    hunk.header,
    ...hunk.lines.map((line) => sign(line) + line.text),
  ]);
  let skip = leftOutOnSight(file);
  if (skip === undefined && hasGeneratedMarker(hunks[0]?.lines ?? [])) skip = "generated";
  if (skip === undefined && additions + deletions > MAX_CHANGED_LINES) skip = "too-large";
  const text = [heading(file), ...body].join("\n");
  return { path: file.path, additions, deletions, text, ...(skip ? { skip } : {}) };
}

export interface Selection {
  coverage: Coverage;
  /** The reviewed files' diffs, in the order they go in the prompt. */
  diff: string;
}

/** Picks the files whose diff fits the budget, sources first. */
export function selectFiles(files: FilePatch[], budget = DIFF_BUDGET_CHARS): Selection {
  const candidates = files.map(candidate);
  const order = candidates
    .filter((file) => file.skip === undefined)
    .toSorted((a, b) => rank(a.path) - rank(b.path));
  const reviewed: Candidate[] = [];
  let left = budget;
  for (const file of order) {
    if (file.text.length > left) {
      file.skip = "budget";
      continue;
    }
    reviewed.push(file);
    left -= file.text.length + 2;
  }
  const strip = ({ path, additions, deletions }: Candidate) => ({ path, additions, deletions });
  return {
    coverage: {
      reviewed: reviewed.map(strip),
      skipped: candidates.flatMap((file) =>
        file.skip === undefined ? [] : [{ ...strip(file), reason: file.skip }],
      ),
    },
    diff: reviewed.map((file) => file.text).join("\n\n"),
  };
}

/** What a run would cover, for the picker before any quota is spent. */
export function reviewCoverage(files: FilePatch[]): Coverage {
  return selectFiles(files).coverage;
}
