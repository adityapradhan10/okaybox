// Draws a Mermaid diagram as SVG: a reviewer's, or the Summary's drawn from file paths. The source is
// untrusted: Mermaid runs at its strict security level with plain-text labels, its directives are
// removed first, and its SVG goes through DOMPurify before it's shown.
import mermaid from "mermaid";

import { sanitizeSvg } from "./markdown.ts";
import { withoutDirectives } from "./sanitize.ts";
import { atNaturalSize } from "./svgSize.ts";

/** Mermaid's theme colours, each from one of the app's tokens. */
const COLOURS = {
  background: "--bg-raised",
  mainBkg: "--bg-raised",
  primaryColor: "--bg-raised",
  primaryTextColor: "--fg",
  primaryBorderColor: "--border-input",
  secondaryColor: "--bg-sunken",
  tertiaryColor: "--bg-neutral",
  nodeBorder: "--border-input",
  lineColor: "--fg-muted",
  textColor: "--fg",
  titleColor: "--fg",
  clusterBkg: "--bg-sunken",
  clusterBorder: "--border",
  edgeLabelBackground: "--bg-raised",
  noteBkgColor: "--bg-neutral",
  noteTextColor: "--fg",
  noteBorderColor: "--border",
} as const;

/** The tokens as colours Mermaid can read, from an element that takes each one in turn. */
function themeVariables(): Record<string, string> {
  const probe = document.createElement("span");
  document.body.append(probe);
  const resolve = (token: string) => {
    probe.style.color = `var(${token})`;
    return getComputedStyle(probe).color;
  };
  const colours = Object.fromEntries(
    Object.entries(COLOURS).map(([name, token]) => [name, resolve(token)]),
  );
  probe.remove();
  // A font every image can draw with: the diagram shows as an image, which can't use the app's own.
  return { ...colours, fontFamily: "ui-sans-serif, system-ui, sans-serif", fontSize: "14px" };
}

let drawn = 0;

/** The diagram's sanitized SVG, at the size Mermaid drew it. Throws when Mermaid can't parse the source. */
export async function drawDiagram(source: string, dark: boolean): Promise<string> {
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    htmlLabels: false,
    flowchart: { htmlLabels: false },
    suppressErrorRendering: true,
    theme: "base",
    darkMode: dark,
    themeVariables: themeVariables(),
  });
  drawn += 1;
  const { svg } = await mermaid.render(`okaybox-diagram-${drawn}`, withoutDirectives(source));
  return atNaturalSize(sanitizeSvg(svg));
}
