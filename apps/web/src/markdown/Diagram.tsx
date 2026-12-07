// A diagram, as an image of Mermaid's SVG. Mermaid loads on its own, once the window is idle after
// a diagram first shows, so it never holds up opening a PR, and draws it again when the colour
// scheme changes. Source it can't read shows as text.
import { useEffect, useState, useSyncExternalStore } from "react";

import styles from "./Markdown.module.css";

const DARK = "(prefers-color-scheme: dark)";
/** The longest a diagram waits for an idle moment, in ms. */
const IDLE_WAIT = 1000;

function useDark(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const query = matchMedia(DARK);
      query.addEventListener("change", changed);
      return () => query.removeEventListener("change", changed);
    },
    () => matchMedia(DARK).matches,
  );
}

const svgImage = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

type Drawing = { svg: string } | { failed: true } | null;

function useDrawing(source: string): Drawing {
  const dark = useDark();
  const [drawing, setDrawing] = useState<Drawing>(null);
  useEffect(() => {
    let live = true;
    const show = (next: Drawing) => void (live && setDrawing(next));
    const idle = requestIdleCallback(
      () =>
        void import("./diagram.ts")
          .then(({ drawDiagram }) => drawDiagram(source, dark))
          .then((svg) => show({ svg }))
          .catch(() => show({ failed: true })),
      { timeout: IDLE_WAIT },
    );
    return () => {
      live = false;
      cancelIdleCallback(idle);
    };
  }, [source, dark]);
  return drawing;
}

function Source({ source }: { source: string }) {
  return (
    <details className={styles.diagramSource}>
      <summary>The diagram couldn't be drawn. Show its source.</summary>
      <pre>{source}</pre>
    </details>
  );
}

export function Diagram({ source }: { source: string }) {
  const drawing = useDrawing(source);
  if (drawing === null) return <div className={styles.diagram} aria-busy="true" />;
  if ("failed" in drawing) return <Source source={source} />;
  // An image, not inline SVG: a `style` the diagram's author wrote can't reach the app's page, and
  // nothing in it can run or load. The SVG also went through DOMPurify (sanitize.ts).
  return (
    <div className={styles.diagram}>
      <img src={svgImage(drawing.svg)} alt="Diagram of the change" />
    </div>
  );
}
