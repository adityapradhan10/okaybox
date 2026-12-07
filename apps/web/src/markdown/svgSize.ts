// Mermaid sizes its SVG to fill its box (`width="100%"`, a `max-width`), so a wide diagram shrinks
// until its text can't be read. This gives the SVG its drawn size instead, from its viewBox, so it
// shows at the font size it was drawn with and scrolls sideways when it's wider than the gist.

/** The root `<svg>` tag with `width` and `height` from its viewBox, and no `max-width`. */
export function atNaturalSize(svg: string): string {
  const tag = /<svg\b[^>]*>/.exec(svg)?.[0];
  const box =
    tag &&
    /\bviewBox="([^"]+)"/
      .exec(tag)?.[1]
      ?.trim()
      .split(/[\s,]+/)
      .map(Number);
  if (!tag || !box || box.length !== 4) return svg;
  const [, , width, height] = box as [number, number, number, number];
  if (!(width > 0 && height > 0)) return svg;
  const sized = tag
    .replace(/\s(width|height)="[^"]*"/g, "")
    .replace(/max-width:\s*[^;"]*;?\s*/g, "")
    .replace(/^<svg\b/, `<svg width="${Math.ceil(width)}" height="${Math.ceil(height)}"`);
  return svg.replace(tag, sized);
}
