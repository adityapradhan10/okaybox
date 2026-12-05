// Turns key presses into actions. One listener on window, fed by the registry.
// Scopes come from the focused element: global always, plus any `data-scope`
// on it or its ancestors (space-separated when there are several). Inside a menu or popover
// (`data-own-keys` on the popup), keys are the popup's: arrows, letters and Esc work it.
import {
  chordOf,
  isCommandChord,
  parseBinding,
  step,
  type Binding,
  type KeyPress,
  type Scope,
} from "@okaybox/shared";

export interface Action {
  /** Stable id, e.g. "inbox.refresh". */
  id: string;
  /** What the palette and the `?` sheet show. */
  title: string;
  scope: Scope;
  /** Bindings like "R", "$mod+k" or "g i". An action with none is palette-only. */
  keys?: readonly string[];
  /** When it returns false, the action has no effect right now: no key, no palette entry. */
  when?: () => boolean;
  run(): void;
}

/** The shape of a DOM element this module reads, so tests can pass plain objects. */
interface Target {
  tagName?: string;
  isContentEditable?: boolean;
  dataset?: { scope?: string; ownKeys?: string };
  getAttribute?(name: string): string | null;
  parentElement?: Target | null;
}

export interface KeyEvent extends KeyPress {
  repeat: boolean;
  isComposing: boolean;
  target: unknown;
  preventDefault(): void;
}

/** How long the second key of a sequence like `g i` may take. */
const SEQUENCE_MS = 1000;

const TYPING_TAGS = /^(INPUT|TEXTAREA|SELECT)$/;
const TYPING_ROLES = /^(textbox|searchbox|combobox|spinbutton)$/;

/** True when the target takes typed text, so bare keys belong to it. */
function isTyping(target: unknown): boolean {
  const el = target as Target | null;
  if (!el) return false;
  if (el.isContentEditable === true || TYPING_TAGS.test(el.tagName ?? "")) return true;
  return TYPING_ROLES.test(el.getAttribute?.("role") ?? "");
}

/** Enter on a focused button or link presses it. */
const PRESSED_BY_ENTER = /^(BUTTON|A|SUMMARY)$/;

const isPressed = (chord: string, target: unknown) =>
  chord === "Enter" && PRESSED_BY_ENTER.test((target as Target | null)?.tagName ?? "");

/** The scopes active at an element: global, then each `data-scope` up its ancestors. */
export function scopesAt(target: unknown): Scope[] {
  const scopes: Scope[] = ["global"];
  for (let el = target as Target | null; el; el = el.parentElement ?? null) {
    const scope = el.dataset?.scope;
    if (scope) scopes.push(...(scope.split(" ") as Scope[]));
  }
  return scopes;
}

/** True inside a popup that handles its own keys, such as a menu; only ⌘/Ctrl chords pass it. */
function inPopup(target: unknown): boolean {
  for (let el = target as Target | null; el; el = el.parentElement ?? null) {
    if (el.dataset?.ownKeys !== undefined) return true;
  }
  return false;
}

export const isLive = (action: Action, scopes: readonly Scope[]): boolean =>
  scopes.includes(action.scope) && (action.when?.() ?? true);

const bindingsOf = (actions: readonly Action[], mac: boolean): Binding[] =>
  actions.flatMap((action) =>
    (action.keys ?? []).map((keys) => ({ id: action.id, chords: parseBinding(keys, mac) })),
  );

/** The chord to dispatch, or null when the press is not the registry's. */
function chordFor(event: KeyEvent): string | null {
  if (event.isComposing) return null;
  const chord = chordOf(event);
  if (!chord || isPressed(chord, event.target)) return null;
  if (inPopup(event.target)) return isCommandChord(chord) ? chord : null;
  const typingOk = chord === "Escape" || isCommandChord(chord);
  return isTyping(event.target) && !typingOk ? null : chord;
}

/** A keydown handler that runs the matching live action. Asks for the actions on each press. */
export function createDispatcher(
  actions: () => readonly Action[],
  mac: boolean,
  now: () => number = Date.now,
): (event: KeyEvent) => void {
  let pending: string[] = [];
  let at = 0;
  return (event) => {
    const chord = chordFor(event);
    if (!chord) return;
    const live = actions().filter((action) => isLive(action, scopesAt(event.target)));
    const bindings = bindingsOf(live, mac);
    if (event.repeat) {
      // Holding a key runs nothing more, but stays ours: a held Ctrl+R must not reach the app menu.
      if (step(bindings, [], chord).result.kind !== "none") event.preventDefault();
      return;
    }
    const fresh = now() - at > SEQUENCE_MS ? [] : pending;
    const { pending: next, result } = step(bindings, fresh, chord);
    pending = next;
    at = now();
    if (result.kind === "none") return;
    event.preventDefault();
    if (result.kind === "match") live.find((action) => action.id === result.id)?.run();
  };
}
