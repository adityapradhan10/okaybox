// Words of a finding, normalized so that rewordings of the same problem overlap.
// Tokenized once per finding object and cached, so callers pass plain findings.

import { textParts } from "./suggestion.ts";
import { PREFIX_SYNONYMS, STOP_WORDS, SYNONYMS } from "./words.ts";

/** The text two findings are compared by. */
export interface Wording {
  title: string;
  body: string;
}

export interface Tokens {
  title: ReadonlySet<string>;
  /** Title and body together. */
  all: ReadonlySet<string>;
  /** Identifiers the title names in backticks, as whole lowercase words. */
  subjects: ReadonlySet<string>;
}

/** A crude suffix stemmer with length guards. */
function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

function canonical(word: string): string {
  const prefix = PREFIX_SYNONYMS.find((p) => word.startsWith(p));
  if (prefix !== undefined) return prefix;
  const stemmed = stem(word);
  return SYNONYMS.get(word) ?? SYNONYMS.get(stemmed) ?? stemmed;
}

/** Splits camelCase, strips accents, lowercases and splits on anything not a letter or digit. */
function words(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/);
}

/** The compared words of a text: no stop words, synonyms mapped, suffixes stemmed. */
export function tokens(text: string): Set<string> {
  const out = new Set<string>();
  for (const word of words(text)) {
    if (word.length < 2 || STOP_WORDS.has(word)) continue;
    const mapped = canonical(word);
    if (!STOP_WORDS.has(mapped)) out.add(mapped);
  }
  return out;
}

/** Identifiers inside backticks: `` `new Date(str)` `` → new, date, str. */
export function subjects(title: string): Set<string> {
  const out = new Set<string>();
  for (const [, code = ""] of title.matchAll(/`([^`]+)`/g)) {
    for (const word of code.toLowerCase().split(/[^a-z0-9_$]+/)) if (word) out.add(word);
  }
  return out;
}

/** The body without GitHub suggestion blocks: suggested code is not part of the compared text. */
export const withoutSuggestions = (body: string): string =>
  textParts(body)
    .filter((part) => part.kind === "text")
    .map((part) => part.text)
    .join("\n");

const cache = new WeakMap<Wording, Tokens>();

export function tokensOf(wording: Wording): Tokens {
  const cached = cache.get(wording);
  if (cached) return cached;
  const title = tokens(wording.title);
  const all = new Set([...title, ...tokens(withoutSuggestions(wording.body))]);
  const result = { title, all, subjects: subjects(wording.title) };
  cache.set(wording, result);
  return result;
}
