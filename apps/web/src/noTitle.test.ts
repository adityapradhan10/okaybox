// Every hover tooltip is the app's own (ui/tip.ts). A `title` on an HTML element would make the
// browser draw its own box as well, so none may have one; components may still take a `title`
// prop when it's a heading, such as SectionHeader's.
import { describe, expect, it } from "vitest";

const sources = import.meta.glob<string>("./**/*.tsx", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** The tag of the JSX element whose attributes include the one at `at`. */
function tagAt(source: string, at: number): string | undefined {
  const before = source.slice(0, at);
  const open = [...before.matchAll(/<([A-Za-z][\w.]*)/g)].at(-1);
  return open?.[1];
}

/** Each `title=` on an HTML element, as "file: tag". */
function titledElements(files: Record<string, string>): string[] {
  return Object.entries(files).flatMap(([file, source]) =>
    [...source.matchAll(/\stitle=/g)]
      .map((match) => tagAt(source, match.index))
      .filter((tag) => tag !== undefined && /^[a-z]/.test(tag))
      .map((tag) => `${file}: <${tag}>`),
  );
}

describe("tooltips", () => {
  it("finds a title on an HTML element, not on a component", () => {
    const files = { "a.tsx": '<span title="x" />\n<SectionHeader title="Files" />' };
    expect(titledElements(files)).toEqual(["a.tsx: <span>"]);
  });

  it("no HTML element in the renderer has a title", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(10);
    expect(titledElements(sources)).toEqual([]);
  });
});
