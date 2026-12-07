// A PR description or comment drawn as GitHub would, from Markdown that other people wrote. The
// renderer loads on its own after the screen first paints, and each body is drawn once. See
// sanitize.ts for what may stay; images come through main, links open in the browser.
import { useEffect, useState } from "react";

import styles from "./Markdown.module.css";

const KEPT = 50;
const drawn = new Map<string, string>();

function remember(source: string, html: string) {
  drawn.set(source, html);
  if (drawn.size > KEPT) drawn.delete(drawn.keys().next().value ?? "");
}

/** The sanitized HTML of `source`, or null while the renderer loads. */
function useMarkdown(source: string): string | null {
  const [html, setHtml] = useState(() => drawn.get(source) ?? null);
  useEffect(() => {
    const known = drawn.get(source);
    setHtml(known ?? null);
    if (known !== undefined) return;
    let live = true;
    void import("./markdown.ts").then(({ renderMarkdown }) => {
      const out = renderMarkdown(source);
      remember(source, out);
      if (live) setHtml(out);
    });
    return () => void (live = false);
  }, [source]);
  return html;
}

export function Markdown({ source, className = "" }: { source: string; className?: string }) {
  const html = useMarkdown(source);
  if (html === null) return <div className={`${styles.loading} ${className}`} aria-busy="true" />;
  // The HTML went through DOMPurify with HTML_CONFIG and secureElement (sanitize.ts).
  return (
    <div className={`${styles.markdown} ${className}`} dangerouslySetInnerHTML={{ __html: html }} />
  );
}
