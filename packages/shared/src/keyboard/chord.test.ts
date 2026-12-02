import { describe, expect, it } from "vitest";

import {
  chordOf,
  compareBindings,
  formatBinding,
  isBinding,
  isCommandChord,
  parseBinding,
  type KeyPress,
} from "./chord.ts";

const press = (key: string, extra: Partial<KeyPress> = {}): KeyPress => ({
  key,
  code: "",
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  ...extra,
});

describe("parseBinding", () => {
  it.each([
    ["R", false, ["R"]],
    ["?", false, ["?"]],
    ["g i", false, ["g", "i"]],
    ["$mod+k", true, ["Meta+k"]],
    ["$mod+k", false, ["Ctrl+k"]],
    ["$mod+,", false, ["Ctrl+,"]],
    ["Esc", false, ["Escape"]],
    ["shift+r", false, ["R"]],
    ["Shift+Enter", false, ["Shift+Enter"]],
    ["+", false, ["+"]],
    ["Ctrl++", false, ["Ctrl++"]],
    ["Ctrl+Space", false, ["Ctrl+Space"]],
    ["Meta+Alt+Ctrl+x", false, ["Ctrl+Alt+Meta+x"]],
  ])("parses %s (mac: %s)", (binding, mac, chords) => {
    expect(parseBinding(binding, mac)).toEqual(chords);
  });

  it("refuses an unknown modifier", () => {
    expect(() => parseBinding("Hyper+k", false)).toThrow(/Hyper/);
  });
});

describe("chordOf", () => {
  it.each([
    [press("R", { shiftKey: true }), "R"],
    [press("r"), "r"],
    [press("?", { shiftKey: true, code: "Slash" }), "?"],
    [press("k", { metaKey: true }), "Meta+k"],
    [press("k", { ctrlKey: true }), "Ctrl+k"],
    [press("K", { ctrlKey: true, shiftKey: true }), "Ctrl+K"],
    [press("Escape"), "Escape"],
    [press("Esc"), "Escape"],
    [press("Enter", { shiftKey: true }), "Shift+Enter"],
    // Caps Lock flips the case of event.key, not shiftKey.
    [press("K", { ctrlKey: true }), "Ctrl+k"],
    [press("R"), "r"],
    [press("r", { shiftKey: true }), "R"],
    // A Cyrillic layout gives "л" for the K key; ⌥K on macOS gives "˚".
    [press("л", { code: "KeyK" }), "k"],
    [press("Л", { code: "KeyK", shiftKey: true }), "K"],
    // A space, or ⌥Space's no-break space on macOS.
    [press(" ", { ctrlKey: true }), "Ctrl+Space"],
    [press("\u00a0", { altKey: true }), "Alt+Space"],
    [press("+", { ctrlKey: true, shiftKey: true }), "Ctrl++"],
    [press("˚", { code: "KeyK", altKey: true }), "Alt+k"],
  ])("reads %o as %s", (event, chord) => {
    expect(chordOf(event)).toBe(chord);
  });

  it.each(["Shift", "Control", "Meta", "Alt"])("ignores %s on its own", (key) => {
    expect(chordOf(press(key))).toBeNull();
  });

  it("agrees with parseBinding", () => {
    expect(chordOf(press("k", { metaKey: true }))).toBe(parseBinding("$mod+k", true)[0]);
    expect(chordOf(press("k", { ctrlKey: true }))).toBe(parseBinding("$mod+k", false)[0]);
  });
});

describe("isCommandChord", () => {
  it.each([
    ["Ctrl+k", true],
    ["Meta+k", true],
    ["Ctrl+Alt+k", true],
    ["Alt+Meta+,", true],
    ["k", false],
    ["Alt+k", false],
    ["Escape", false],
  ])("%s → %s", (chord, expected) => {
    expect(isCommandChord(chord)).toBe(expected);
  });
});

describe("formatBinding", () => {
  it.each([
    ["$mod+k", true, ["⌘K"]],
    ["$mod+k", false, ["Ctrl+K"]],
    ["g i", false, ["g", "i"]],
    ["R", false, ["R"]],
    ["Escape", true, ["Esc"]],
    ["Shift+Enter", true, ["⇧Enter"]],
    ["Ctrl+K", false, ["Ctrl+Shift+K"]],
    ["Meta+K", true, ["⇧⌘K"]],
    ["Ctrl++", false, ["Ctrl++"]],
    ["Ctrl+PageUp", false, ["Ctrl+PageUp"]],
    ["Alt+Shift+Enter", false, ["Alt+Shift+Enter"]],
  ])("shows %s (mac: %s) as %o", (binding, mac, labels) => {
    expect(formatBinding(binding, mac)).toEqual(labels);
  });
});

describe("compareBindings", () => {
  it.each([
    ["$mod+k", "Ctrl+k", "same"],
    ["g", "g i", "prefix"],
    ["g i", "g", "prefix"],
    ["g i", "g s", "apart"],
    ["r", "R", "apart"],
  ])("%s and %s: %s", (a, b, expected) => {
    expect(compareBindings(a, b, false)).toBe(expected);
  });
});

describe("isBinding", () => {
  it.each([
    ["g i", true],
    ["Ctrl++", true],
    ["Hyper+k", false],
    ["", false],
  ])("%s → %s", (text, expected) => {
    expect(isBinding(text, false)).toBe(expected);
  });
});
