// What may stay in HTML from a PR's description or comments, and in a Mermaid diagram's SVG. Both
// are written by other people, so they're untrusted: DOMPurify drops scripts, event handlers and
// javascript: addresses, these settings drop anything that loads, embeds or restyles, and
// `secureElement` sends every image through main and every link to the browser.
// See docs/internals/04_github.md#images.
import { proxiedImage } from "@okaybox/shared";
import type { Config } from "dompurify";

/** Tags that embed, submit, restyle or load something. Their content stays when it's text. */
const EMBEDS = [
  "style",
  "link",
  "meta",
  "base",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "form",
  "input",
  "button",
  "select",
  "option",
  "textarea",
  "video",
  "audio",
  "source",
  "track",
  "picture",
  "template",
  "dialog",
];

/** Attributes that restyle, collide with the app's own ids and classes, or load something. */
const LOADERS = [
  "style",
  "class",
  "id",
  "srcset",
  "action",
  "formaction",
  "ping",
  "background",
  "poster",
];

export const HTML_CONFIG = {
  USE_PROFILES: { html: true },
  FORBID_TAGS: [...EMBEDS, "svg", "math"],
  FORBID_ATTR: LOADERS,
  ALLOW_DATA_ATTR: false,
} satisfies Config;

/**
 * Mermaid's SVG keeps its own `<style>` and ids, which its colours hang on; nothing else loads. A
 * node with a `click` link keeps its `<a>`, so its label stays, but never the link's address.
 */
export const SVG_CONFIG = {
  USE_PROFILES: { svg: true, svgFilters: true },
  ADD_TAGS: ["style"],
  FORBID_TAGS: ["foreignObject", "image", "use", "script", "iframe"],
  FORBID_ATTR: ["href", "xlink:href", "srcset", "ping"],
  ALLOW_DATA_ATTR: false,
} satisfies Config;

/** The parts of a DOM element `secureElement` touches, so tests can pass plain objects. */
export interface ElementLike {
  tagName: string;
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

/** An https link, as the browser opens it; null for anything else, relative links included. */
export function safeHref(href: string): string | null {
  try {
    const url = new URL(href.trim());
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function secureImage(img: ElementLike) {
  const proxied = proxiedImage(img.getAttribute("src") ?? "");
  if (proxied) img.setAttribute("src", proxied);
  else img.removeAttribute("src");
  img.setAttribute("loading", "lazy");
  img.setAttribute("decoding", "async");
}

function secureLink(link: ElementLike) {
  const href = safeHref(link.getAttribute("href") ?? "");
  if (href) {
    link.setAttribute("href", href);
    // The window opens no page itself: main sends it to the browser.
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noreferrer noopener");
  } else {
    link.removeAttribute("href");
    link.removeAttribute("target");
  }
}

/**
 * A reviewer's Mermaid source without its directives (`%%{init: ...}%%`), which could change the
 * diagram's settings, such as its security level or theme.
 */
export const withoutDirectives = (source: string): string =>
  source.replace(/%%\{[\s\S]*?\}%%/g, "").trim();

/** A `title` becomes the app's own tooltip, so the browser never draws its box (ui/tip.ts). */
function ownTooltip(element: ElementLike) {
  const title = element.getAttribute("title");
  if (title === null) return;
  element.removeAttribute("title");
  if (title.trim()) element.setAttribute("data-tip", title);
}

/**
 * After DOMPurify's own pass: images load only through main, links only open in the browser, and
 * a title shows as the app's tooltip.
 */
export function secureElement(element: ElementLike): void {
  ownTooltip(element);
  const tag = element.tagName.toLowerCase();
  if (tag === "img") secureImage(element);
  else if (tag === "a") secureLink(element);
}
