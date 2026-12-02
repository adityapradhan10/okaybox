// Pure parts of the keyboard layer: chords, sequence matching and palette scoring.
// The registry and the key listener live in apps/web.

/** Where an action applies. Global actions work everywhere. */
export type Scope = "global" | "pr" | "diff" | "thread" | "drafts" | "editor" | "settings";

export {
  chordOf,
  compareBindings,
  formatBinding,
  isBinding,
  isCommandChord,
  parseBinding,
  type KeyPress,
} from "./chord.ts";
export { rank } from "./fuzzy.ts";
export { step, type Binding } from "./match.ts";
