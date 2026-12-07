import { describe, expect, it } from "vitest";

import {
  HTML_CONFIG,
  safeHref,
  secureElement,
  SVG_CONFIG,
  withoutDirectives,
  type ElementLike,
} from "./sanitize.ts";

/** An element with attributes, as the sanitizer's hook sees one. */
function element(tagName: string, attributes: Record<string, string>) {
  const attrs = new Map(Object.entries(attributes));
  const el: ElementLike = {
    tagName,
    getAttribute: (name) => attrs.get(name) ?? null,
    setAttribute: (name, value) => void attrs.set(name, value),
    removeAttribute: (name) => void attrs.delete(name),
  };
  return { el, attrs: () => Object.fromEntries(attrs) };
}

describe("secureElement", () => {
  it("sends a GitHub image through main, lazily", () => {
    const src = "https://github.com/user-attachments/assets/1";
    const { el, attrs } = element("IMG", { src, alt: "Screenshot" });
    secureElement(el);
    expect(attrs()).toEqual({
      src: `okaybox-image://github/?url=${encodeURIComponent(src)}`,
      alt: "Screenshot",
      loading: "lazy",
      decoding: "async",
    });
  });

  it.each([
    "https://example.com/track.png",
    "http://github.com/a.png",
    "data:image/svg+xml,<svg onload=alert(1)>",
    "okaybox-image://github/?url=https%3A%2F%2Fexample.com",
  ])("drops the source of an image from %s", (src) => {
    const { el, attrs } = element("img", { src });
    secureElement(el);
    expect(attrs()).not.toHaveProperty("src");
  });

  it("opens an https link in the browser", () => {
    const { el, attrs } = element("A", { href: " https://github.com/o/r/issues/1 " });
    secureElement(el);
    expect(attrs()).toEqual({
      href: "https://github.com/o/r/issues/1",
      target: "_blank",
      rel: "noreferrer noopener",
    });
  });

  it.each(["javascript:alert(1)", "/o/r/pull/2", "file:///etc/passwd", "http://example.com"])(
    "takes the address off a link to %s",
    (href) => {
      const { el, attrs } = element("a", { href, target: "_self" });
      secureElement(el);
      expect(attrs()).toEqual({});
    },
  );

  it("leaves other elements alone", () => {
    const { el, attrs } = element("p", { lang: "en" });
    secureElement(el);
    expect(attrs()).toEqual({ lang: "en" });
  });

  it("shows a title as the app's tooltip, not the browser's", () => {
    const { el, attrs } = element("a", { title: "The docs", href: "https://a.b/" });
    secureElement(el);
    expect(attrs()).toMatchObject({ "data-tip": "The docs" });
    expect(attrs()).not.toHaveProperty("title");
    const blank = element("p", { title: " " });
    secureElement(blank.el);
    expect(blank.attrs()).toEqual({});
  });
});

describe("safeHref", () => {
  it("keeps https only", () => {
    expect(safeHref("https://github.com")).toBe("https://github.com/");
    expect(safeHref("mailto:a@b.c")).toBeNull();
    expect(safeHref("not a url")).toBeNull();
  });
});

describe("the sanitizer's settings", () => {
  it("drop whatever embeds, submits, restyles or loads in a description", () => {
    for (const tag of ["script", "iframe", "form", "style", "object", "embed", "svg", "link"]) {
      if (tag !== "script") expect(HTML_CONFIG.FORBID_TAGS).toContain(tag);
    }
    for (const attribute of ["style", "class", "id", "srcset"]) {
      expect(HTML_CONFIG.FORBID_ATTR).toContain(attribute);
    }
    expect(HTML_CONFIG.ALLOW_DATA_ATTR).toBe(false);
  });

  it("keep a diagram's own styles but nothing that links, embeds or loads", () => {
    expect(SVG_CONFIG.ADD_TAGS).toEqual(["style"]);
    for (const tag of ["foreignObject", "image", "use", "script"]) {
      expect(SVG_CONFIG.FORBID_TAGS).toContain(tag);
    }
    expect(SVG_CONFIG.FORBID_ATTR).toContain("href");
  });
});

describe("withoutDirectives", () => {
  it("drops Mermaid's init directives, wherever they are", () => {
    const source =
      '%%{init: {"securityLevel": "loose"}}%%\nflowchart LR\n  a --> b\n%%{ init: { "theme": "dark" } }%%';
    expect(withoutDirectives(source)).toBe("flowchart LR\n  a --> b");
  });

  it("keeps plain comments", () => {
    expect(withoutDirectives("flowchart LR\n%% a note\na --> b")).toBe(
      "flowchart LR\n%% a note\na --> b",
    );
  });
});
