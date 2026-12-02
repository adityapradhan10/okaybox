// Key bindings as written in the registry ("$mod+k", "g i", "?") and key presses,
// both reduced to the same canonical chord strings so matching is string equality.
//
// A chord is modifiers in a fixed order (Ctrl, Alt, Shift, Meta), then the key.
// For a single-character key, Shift is part of the character ("R", "?") and is
// left out of the chord, so `?` matches however the layout produces it.

/** The KeyboardEvent fields a chord is made from. */
export interface KeyPress {
  key: string;
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

const ORDER = ["Ctrl", "Alt", "Shift", "Meta"] as const;
type Modifier = (typeof ORDER)[number];

const NAMED: Record<string, string> = { esc: "Escape", escape: "Escape", enter: "Enter" };

/** A space can't stand for itself in a binding, where it separates chords. */
const isSpace = (key: string) => /^\s$/.test(key);

const canonical = (mods: ReadonlySet<Modifier>, key: string): string => {
  const kept = ORDER.filter((mod) => mods.has(mod) && !(mod === "Shift" && key.length === 1));
  return [...kept, key].join("+");
};

const modifierOf = (name: string, mac: boolean): Modifier => {
  if (name === "$mod") return mac ? "Meta" : "Ctrl";
  const mod = ORDER.find((m) => m.toLowerCase() === name.toLowerCase());
  if (!mod) throw new Error(`Unknown modifier "${name}"`);
  return mod;
};

/** "Ctrl+k" is Ctrl and k; "+" and "Ctrl++" end in the plus key. */
const splitChord = (chord: string): string[] => chord.split(/\+(?=.)/);

function parseChord(chord: string, mac: boolean): string {
  const parts = splitChord(chord);
  const name = parts.pop() ?? "";
  const mods = new Set(parts.map((part) => modifierOf(part, mac)));
  const key = name.length === 1 ? name : (NAMED[name.toLowerCase()] ?? name);
  return canonical(mods, mods.has("Shift") && key.length === 1 ? key.toUpperCase() : key);
}

/**
 * Parses a binding into its chords: "g i" is two, "$mod+k" one. `$mod` is ⌘ on
 * macOS and Ctrl elsewhere.
 */
export const parseBinding = (binding: string, mac: boolean): string[] =>
  binding
    .trim()
    .split(/\s+/)
    .map((chord) => parseChord(chord, mac));

/**
 * The key a press means. A non-Latin layout, or ⌥ on macOS, gives a character
 * that no binding names; fall back to the physical letter key then. A letter's
 * case comes from Shift alone, so Caps Lock doesn't turn `r` into `R`.
 */
function keyOf({ key, code, shiftKey }: KeyPress): string {
  const physical = key.length === 1 && key > "~" ? /^Key([A-Z])$/.exec(code)?.[1] : undefined;
  const letter = physical ?? key;
  if (isSpace(key)) return "Space";
  if (/^[a-z]$/i.test(letter)) return shiftKey ? letter.toUpperCase() : letter.toLowerCase();
  return NAMED[key.toLowerCase()] ?? key;
}

/** The chord for a key press, or null for a press of a modifier on its own. */
export function chordOf(press: KeyPress): string | null {
  if (/^(Control|Alt|Shift|Meta|AltGraph|CapsLock)$/.test(press.key)) return null;
  const mods = new Set<Modifier>();
  if (press.ctrlKey) mods.add("Ctrl");
  if (press.altKey) mods.add("Alt");
  if (press.shiftKey) mods.add("Shift");
  if (press.metaKey) mods.add("Meta");
  return canonical(mods, keyOf(press));
}

/** True when the chord holds ⌘ or Ctrl: such a chord is never typed text. */
export const isCommandChord = (chord: string): boolean => /(^|\+)(Ctrl|Meta)\+./.test(chord);

const SYMBOLS: Record<Modifier, string> = { Ctrl: "⌃", Alt: "⌥", Shift: "⇧", Meta: "⌘" };
const LABELS: Record<string, string> = {
  Escape: "Esc",
  Enter: "Enter",
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
};

const labelChord = (chord: string, mac: boolean): string => {
  const parts = splitChord(chord);
  const key = parts.pop() ?? "";
  // "Ctrl+K" is written with a capital either way, so a shifted letter names its Shift.
  const shifted = parts.length > 0 && /^[A-Z]$/.test(key);
  const mods = ORDER.filter((mod) => parts.includes(mod) || (mod === "Shift" && shifted));
  const shown = LABELS[key] ?? (mods.length > 0 && key.length === 1 ? key.toUpperCase() : key);
  if (mac) return [...mods.map((mod) => SYMBOLS[mod]), shown].join("");
  return [...mods, shown].join("+");
};

/** How a binding is shown: one label per chord, e.g. ["⌘K"], ["Ctrl+K"] or ["g", "i"]. */
export const formatBinding = (binding: string, mac: boolean): string[] =>
  parseBinding(binding, mac).map((chord) => labelChord(chord, mac));

/** "same" keys, "prefix" when one is the start of the other, or "apart". Only "apart" ones can both work. */
export function compareBindings(a: string, b: string, mac: boolean): "same" | "prefix" | "apart" {
  const [one, two] = [parseBinding(a, mac), parseBinding(b, mac)];
  const shared = Math.min(one.length, two.length);
  if (one.slice(0, shared).join(" ") !== two.slice(0, shared).join(" ")) return "apart";
  return one.length === two.length ? "same" : "prefix";
}

/** False for text that isn't a binding, such as an unknown modifier in a hand-edited file. */
export function isBinding(text: string, mac: boolean): boolean {
  try {
    return parseBinding(text, mac).every((chord) => chord !== "");
  } catch {
    return false;
  }
}
