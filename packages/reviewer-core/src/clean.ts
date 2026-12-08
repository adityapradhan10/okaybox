// Fits findings to what GitHub can take: an inline comment sits on lines of one hunk, and a
// suggestion replaces new lines. See docs/internals/03_reviewers.md#from-findings-to-drafts.
import type { FilePatch } from "@okaybox/contracts";
import { parseHunks } from "@okaybox/shared";

import type { Finding } from "./schema.ts";

interface LineAt {
  hunk: number;
  text: string;
}

type Side = Finding["side"];
/** A file's diff lines by side and line number. */
type FileLines = Record<Side, Map<number, LineAt>>;

function indexFile(patch: string): FileLines {
  const lines: FileLines = { LEFT: new Map(), RIGHT: new Map() };
  for (const [hunk, { lines: hunkLines }] of parseHunks(patch).entries()) {
    for (const line of hunkLines) {
      // A context line is in the diff on both sides.
      if (line.newLine !== null) lines.RIGHT.set(line.newLine, { hunk, text: line.text });
      if (line.oldLine !== null && line.kind !== "added") {
        lines.LEFT.set(line.oldLine, { hunk, text: line.text });
      }
    }
  }
  return lines;
}

function indexDiff(files: FilePatch[]): Map<string, FileLines> {
  const index = new Map<string, FileLines>();
  for (const file of files) if (file.patch !== null) index.set(file.path, indexFile(file.patch));
  return index;
}

/** The lines from `line` to `endLine`, or undefined when they leave the first line's hunk. */
function rangeText(finding: Finding, lines: Map<number, LineAt>): string[] | undefined {
  const start = lines.get(finding.line);
  const texts: string[] = [];
  for (let number = finding.line; number <= (finding.endLine ?? finding.line); number += 1) {
    const line = lines.get(number);
    if (line === undefined || line.hunk !== start?.hunk) return undefined;
    texts.push(line.text);
  }
  return texts;
}

/** Keeps a suggestion only when GitHub can apply it and it changes something. */
function keepSuggestion(finding: Finding, current: string[]): boolean {
  const { suggestion } = finding;
  if (suggestion === undefined || finding.side === "LEFT" || suggestion.trim() === "") return false;
  return suggestion.replace(/\n$/, "") !== current.join("\n");
}

/** A range that leaves its hunk is cut to its first line, without its suggestion. */
function fit(finding: Finding, lines: Map<number, LineAt>): Finding {
  const current = rangeText(finding, lines);
  const fitted = { ...finding };
  if (current === undefined) delete fitted.endLine;
  if (current === undefined || !keepSuggestion(finding, current)) delete fitted.suggestion;
  return fitted;
}

export interface CleanedFindings {
  kept: Finding[];
  /** Findings whose first line isn't in the diff, or whose range runs backwards. */
  dropped: Finding[];
}

/**
 * Drops findings on lines outside the diff, cuts ranges GitHub can't comment on, and removes
 * suggestions that are empty, change nothing, or sit on deleted lines.
 */
export function cleanFindings(findings: Finding[], files: FilePatch[]): CleanedFindings {
  const index = indexDiff(files);
  const kept: Finding[] = [];
  const dropped: Finding[] = [];
  for (const finding of findings) {
    const lines = index.get(finding.file)?.[finding.side];
    const backwards = (finding.endLine ?? finding.line) < finding.line;
    if (lines?.has(finding.line) !== true || backwards) dropped.push(finding);
    else kept.push(fit(finding, lines));
  }
  return { kept, dropped };
}
