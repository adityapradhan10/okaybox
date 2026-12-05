// The viewer's own key bindings, over the registry's defaults: which keys an
// action has now, whether a new key is free, and saving changes through main.
import type { DesktopBridge, KeyBindings } from "@okaybox/contracts";
import { chordOf, compareBindings, isBinding, type KeyPress } from "@okaybox/shared";

import { createStore, type Store } from "../store.ts";
import type { Action } from "./dispatch.ts";

type Keyed = Pick<Action, "id" | "title" | "keys">;

const keysOf = (action: Keyed, changed: KeyBindings): readonly string[] => {
  const key = changed[action.id];
  if (key === undefined) return action.keys ?? [];
  return key === null ? [] : [key];
};

/** The actions with the viewer's keys in place of their defaults. */
export const withKeys = (actions: readonly Action[], changed: KeyBindings): Action[] =>
  actions.map((action) => ({ ...action, keys: keysOf(action, changed) }));

interface Keymap {
  /** The registry's actions, with their default keys. */
  actions: readonly Keyed[];
  changed: KeyBindings;
  mac: boolean;
}

/**
 * The action that already has `binding`, if giving it to `action` would leave one of them without
 * a working key. Scopes don't matter: a key means one thing. The exception is actions that share a
 * default, like R and Esc. The registry's order decides between them, so they may share any key.
 */
export function takenBy(keymap: Keymap, action: Keyed, binding: string): Keyed | undefined {
  const { actions, changed, mac } = keymap;
  const compare = (a: string, b: string) => compareBindings(a, b, mac);
  const sharesDefault = (other: Keyed) =>
    (other.keys ?? []).some((key) => action.keys?.some((mine) => compare(key, mine) === "same"));
  const clashes = (other: Keyed) =>
    keysOf(other, changed).some((key) => {
      const match = compare(key, binding);
      return match === "prefix" || (match === "same" && !sharesDefault(other));
    });
  return actions.find((other) => other.id !== action.id && clashes(other));
}

export type Recorded =
  /** Not a key yet, such as Shift on its own. */
  | { kind: "wait" }
  | { kind: "cancel" }
  /** Tab: cancels, and moves focus as usual. */
  | { kind: "leave" }
  | { kind: "unusable" }
  | { kind: "key"; binding: string };

const FIXED: Record<string, Recorded> = {
  Escape: { kind: "cancel" },
  Tab: { kind: "leave" },
  "Shift+Tab": { kind: "leave" },
  // These press the focused button. A binding would take that away everywhere.
  Enter: { kind: "unusable" },
  Space: { kind: "unusable" },
};

/** Keys without a name of their own: dead keys and input methods. */
const NAMELESS = /(^|\+)(Dead|Process|Unidentified|Compose)$/;

/** What a key press means while a new key is being recorded. */
export function readKey(press: KeyPress & { repeat: boolean }): Recorded {
  const chord = chordOf(press);
  if (!chord) return { kind: "wait" };
  const fixed = FIXED[chord];
  // A held key is the press that started recording, except Tab on its way through the list.
  if (press.repeat && fixed?.kind !== "leave") return { kind: "wait" };
  if (NAMELESS.test(chord)) return { kind: "unusable" };
  return fixed ?? { kind: "key", binding: chord };
}

interface BindingsView {
  changed: KeyBindings;
  /** Why the last change wasn't saved. It still applies until okaybox closes. */
  error: string | null;
}

interface Bindings {
  store: Store<BindingsView>;
  /** Reads the saved bindings. Call when a viewer signs in. */
  load(): Promise<void>;
  /** Gives an action a new key, or turns its key off with null. */
  change(action: Keyed, binding: string | null): Promise<void>;
  /** Puts an action's default back. */
  reset(id: string): Promise<void>;
  resetAll(): Promise<void>;
}

const without = (changed: KeyBindings, id: string): KeyBindings =>
  Object.fromEntries(Object.entries(changed).filter(([key]) => key !== id));

export function createBindings(bridge: DesktopBridge["keyBindings"], mac: boolean): Bindings {
  const store = createStore<BindingsView>({ changed: {}, error: null });

  /** Applies at once, then saves. Each save holds every change, so a later one makes up for a failed one. */
  const apply = async (changed: KeyBindings) => {
    store.set({ ...store.get(), changed });
    const result = await bridge.set(changed);
    store.set({ ...store.get(), error: result.ok ? null : result.error.message });
  };

  const isDefault = ({ keys = [] }: Keyed, binding: string | null) =>
    binding === null
      ? keys.length === 0
      : keys.length === 1 && keys.every((key) => compareBindings(key, binding, mac) === "same");

  const reset = (id: string) => apply(without(store.get().changed, id));

  return {
    store,
    async load() {
      const result = await bridge.get();
      const saved = Object.entries(result.ok ? result.value : {});
      // A hand-edited file can hold anything; what isn't a binding falls back to the default.
      const changed = saved.filter(([, key]) => key === null || isBinding(key, mac));
      store.set({ changed: Object.fromEntries(changed), error: null });
    },
    change: (action, binding) =>
      isDefault(action, binding)
        ? reset(action.id)
        : apply({ ...store.get().changed, [action.id]: binding }),
    reset,
    resetAll: () => apply({}),
  };
}
