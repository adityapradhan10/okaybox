// A repository's colour: one of the tokens' --repo-1 … --repo-8, the same for a name every time.

const COLOURS = 8;

/** 1 to 8, from the name's characters, so a repository keeps its colour across runs. */
export function colourOf(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 1_000_003;
  return (hash % COLOURS) + 1;
}
