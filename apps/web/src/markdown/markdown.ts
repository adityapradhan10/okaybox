// Markdown from GitHub as safe HTML: parsed as GitHub writes it (tables, task lists, line breaks
// kept), then sanitized. Loaded on its own, after the PR screen first paints, so it never adds to
// opening a PR.
import DOMPurify from "dompurify";
import { marked } from "marked";

import { HTML_CONFIG, secureElement, SVG_CONFIG } from "./sanitize.ts";

const purify = DOMPurify(window);
purify.addHook("afterSanitizeAttributes", (node) => {
  if (node instanceof Element) secureElement(node);
});

/** Sanitized HTML; DOMPurify's own checks plus `HTML_CONFIG` and `secureElement`. */
const sanitizeHtml = (html: string): string => purify.sanitize(html, HTML_CONFIG);

/** Mermaid's SVG, with only drawing left: no scripts, links, embedded HTML or loaded images. */
export const sanitizeSvg = (svg: string): string => purify.sanitize(svg, SVG_CONFIG);

/** The HTML of `source`, safe to insert. GitHub's HTML comments, such as a template's hints, go. */
export function renderMarkdown(source: string): string {
  const html = marked.parse(source, { gfm: true, breaks: true, async: false });
  return sanitizeHtml(html);
}
