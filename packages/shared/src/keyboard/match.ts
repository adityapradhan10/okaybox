// Matching key presses against bindings, including two-key sequences like `g i`.

export interface Binding {
  id: string;
  /** Canonical chords, from parseBinding. */
  chords: readonly string[];
}

export type Resolution = { kind: "match"; id: string } | { kind: "prefix" } | { kind: "none" };

const startsWith = (chords: readonly string[], pressed: readonly string[]) =>
  pressed.every((chord, i) => chords[i] === chord);

/**
 * What the chords pressed so far mean. An exact match wins over a longer binding
 * that starts the same way, so a binding must not be the start of another.
 */
export function resolve(bindings: readonly Binding[], pressed: readonly string[]): Resolution {
  const exact = bindings.find(
    (b) => b.chords.length === pressed.length && startsWith(b.chords, pressed),
  );
  if (exact) return { kind: "match", id: exact.id };
  const longer = bindings.some(
    (b) => b.chords.length > pressed.length && startsWith(b.chords, pressed),
  );
  return longer ? { kind: "prefix" } : { kind: "none" };
}

/**
 * Adds a chord to the pending sequence. When the sequence goes nowhere, the
 * chord is tried on its own, so `g` then `R` still refreshes.
 */
export function step(
  bindings: readonly Binding[],
  pending: readonly string[],
  chord: string,
): { pending: string[]; result: Resolution } {
  const result = resolve(bindings, [...pending, chord]);
  if (result.kind === "none" && pending.length > 0) return step(bindings, [], chord);
  return { pending: result.kind === "prefix" ? [...pending, chord] : [], result };
}
