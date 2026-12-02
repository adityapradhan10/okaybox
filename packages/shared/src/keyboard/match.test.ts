import { describe, expect, it } from "vitest";

import { resolve, step, type Binding } from "./match.ts";

const bindings: Binding[] = [
  { id: "refresh", chords: ["R"] },
  { id: "inbox", chords: ["g", "i"] },
  { id: "settings", chords: ["g", "s"] },
  { id: "palette", chords: ["Ctrl+k"] },
];

describe("resolve", () => {
  it("matches a single chord", () => {
    expect(resolve(bindings, ["R"])).toEqual({ kind: "match", id: "refresh" });
  });

  it("waits on the start of a sequence, then matches it", () => {
    expect(resolve(bindings, ["g"])).toEqual({ kind: "prefix" });
    expect(resolve(bindings, ["g", "i"])).toEqual({ kind: "match", id: "inbox" });
  });

  it("matches nothing for an unbound chord", () => {
    expect(resolve(bindings, ["x"])).toEqual({ kind: "none" });
    expect(resolve(bindings, ["g", "x"])).toEqual({ kind: "none" });
  });
});

describe("step", () => {
  it("keeps the pending sequence while it can still match", () => {
    expect(step(bindings, [], "g")).toEqual({ pending: ["g"], result: { kind: "prefix" } });
    expect(step(bindings, ["g"], "s")).toEqual({
      pending: [],
      result: { kind: "match", id: "settings" },
    });
  });

  it("tries the chord on its own when the sequence breaks", () => {
    expect(step(bindings, ["g"], "R")).toEqual({
      pending: [],
      result: { kind: "match", id: "refresh" },
    });
    expect(step(bindings, ["g"], "x")).toEqual({ pending: [], result: { kind: "none" } });
  });

  it("starts a new sequence after a broken one", () => {
    expect(step(bindings, ["g"], "g")).toEqual({ pending: ["g"], result: { kind: "prefix" } });
  });
});
