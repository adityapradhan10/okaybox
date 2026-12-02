// A file's patch as hunks of numbered lines. Used to check where a finding points and to show
// reviewers line numbers they can't miscount.

export type DiffLineKind = "context" | "added" | "deleted";

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
  /** The line in the base; null for an added line. */
  oldLine: number | null;
  /** The line in the head; null for a deleted line. */
  newLine: number | null;
}

export interface Hunk {
  /** The `@@ -a,b +c,d @@` line, with any section heading after it. */
  header: string;
  lines: DiffLine[];
}

const HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

function toLine(raw: string, oldLine: number, newLine: number): DiffLine | undefined {
  const text = raw.slice(1);
  if (raw.startsWith("+")) return { kind: "added", text, oldLine: null, newLine };
  if (raw.startsWith("-")) return { kind: "deleted", text, oldLine, newLine: null };
  if (raw.startsWith(" ")) return { kind: "context", text, oldLine, newLine };
  // `\ No newline at end of file`, or the empty string after a final newline.
  return undefined;
}

/** Parses the hunks of one file's patch, from its first `@@` line. */
export function parseHunks(patch: string): Hunk[] {
  const hunks: Hunk[] = [];
  let oldLine = 0;
  let newLine = 0;
  for (const raw of patch.split("\n")) {
    const header = HEADER.exec(raw);
    if (header) {
      oldLine = Number(header[1]);
      newLine = Number(header[2]);
      hunks.push({ header: raw, lines: [] });
      continue;
    }
    const line = toLine(raw, oldLine, newLine);
    const hunk = hunks.at(-1);
    if (line === undefined || hunk === undefined) continue;
    hunk.lines.push(line);
    if (line.oldLine !== null) oldLine += 1;
    if (line.newLine !== null) newLine += 1;
  }
  return hunks;
}
