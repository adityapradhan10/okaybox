// Recognising a finding the viewer already discarded, by the code it points at and its words.

import { textSim, type Finding, type Side } from "./similarity.ts";

/** What okaybox keeps of a discarded finding, per repo. One per source finding of the draft. */
export interface DiscardFingerprint {
  path: string;
  side: Side;
  /** Raw text, so a tokenizer change doesn't strand stored fingerprints. */
  title: string;
  body: string;
  /** Hashes of the code lines around the finding, from `anchors`. */
  anchors: string[];
}

/** Lines of context taken on each side of a finding for its anchors. */
const ANCHOR_CONTEXT = 2;
/** Text a finding needs to share with a discard that points at the same code. Real runs put
 * the same problem at 0.58 or more and different problems on the same lines at 0.38 or less. */
const ANCHORED_SIM = 0.45;
/**
 * Text a finding needs to share with a discard anywhere in the same file. Reviewers put one problem
 * on lines 216 to 250 apart in real runs, scoring 0.71 to 0.80; different problems in one file
 * scored 0.57 or less.
 */
const CLOSE_WORDING = 0.65;

/** FNV-1a, 32 bits, as 8 hex digits. Not cryptographic: a match also needs similar words. */
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** A line's hash with all whitespace removed, so indentation and line endings don't matter. */
export function lineHash(text: string): string {
  return fnv1a(text.replace(/\s+/g, ""));
}

/**
 * Hashes of the code lines from two before the finding to two after it, from `lines` (line number
 * to text on the finding's side). Lines with fewer than three letters or digits (`}`, `else {`) say
 * nothing about where the finding is, so they're skipped.
 */
export function anchors(finding: Finding, lines: ReadonlyMap<number, string>): string[] {
  const out = new Set<string>();
  const last = (finding.endLine ?? finding.line) + ANCHOR_CONTEXT;
  for (let n = finding.line - ANCHOR_CONTEXT; n <= last; n++) {
    const text = lines.get(n);
    if (text !== undefined && (text.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 3)
      out.add(lineHash(text));
  }
  return [...out];
}

export function fingerprint(
  finding: Finding,
  lines: ReadonlyMap<number, string>,
): DiscardFingerprint {
  const { path, side, title, body } = finding;
  return { path, side, title, body, anchors: anchors(finding, lines) };
}

function hides(fp: DiscardFingerprint, finding: Finding, own: ReadonlySet<string>): boolean {
  if (fp.path !== finding.path || fp.side !== finding.side) return false;
  const sim = textSim(fp, finding);
  if (sim >= ANCHORED_SIM && fp.anchors.some((a) => own.has(a))) return true;
  return sim >= CLOSE_WORDING;
}

/**
 * The discard that hides `finding`, if any. Hidden when it points at the same code (a shared anchor)
 * with loosely similar words, or anywhere in the same file with very close words. Never across files.
 * `own` is the finding's own `anchors`.
 */
export function hiddenBy(
  finding: Finding,
  own: readonly string[],
  discards: readonly DiscardFingerprint[],
): DiscardFingerprint | undefined {
  const set = new Set(own);
  return discards.find((fp) => hides(fp, finding, set));
}
