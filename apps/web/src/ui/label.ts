// A GitHub label's colours in okaybox: its hex colour tinted into the surface for the pill, and the
// same hue darkened (light theme) or lightened (dark theme) for the text until it reads at 4.5:1
// on that tint. The raw colour never goes on text as it is: GitHub lets anyone pick any colour.

type Rgb = readonly [number, number, number];

/** The PR screen's surface in each theme: `--bg-raised` in tokens.css (`--gray-0`, `--gray-925`). */
export const SURFACES = { light: "#ffffff", dark: "#141417" } as const;

/** How much of the label's colour goes into its pill. */
const TINT = { light: 0.18, dark: 0.24 } as const;

const MIN_CONTRAST = 4.5;

/** Below this against the surface, a pill's tint doesn't show. */
const MIN_EDGE = 1.12;

const NEUTRAL: Rgb = [0x88, 0x88, 0x90];

function parse(hex: string): Rgb | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match?.[1]) return null;
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

const toHex = (rgb: Rgb) =>
  `#${rgb.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;

const mix = (a: Rgb, b: Rgb, amount: number): Rgb =>
  [0, 1, 2].map((i) => (a[i] ?? 0) * amount + (b[i] ?? 0) * (1 - amount)) as unknown as Rgb;

function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG's contrast ratio of two colours, from 1 to 21. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(parse(a) ?? NEUTRAL), luminance(parse(b) ?? NEUTRAL)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** The colour moved toward black (`to` 0) or white (`to` 255) by `amount`, keeping its hue. */
const toward = (rgb: Rgb, to: 0 | 255, amount: number): Rgb => mix([to, to, to], rgb, amount);

/** The label's text colour: as close to its own colour as reads at 4.5:1 on `background`. */
function readable(rgb: Rgb, background: Rgb, to: 0 | 255): Rgb {
  for (let amount = 0; amount < 1; amount += 0.05) {
    const text = toward(rgb, to, amount);
    if (contrast(toHex(text), toHex(background)) >= MIN_CONTRAST) return text;
  }
  return [to, to, to];
}

/** A pale label's tint, pushed off the surface far enough that the pill still shows. */
function visible(background: Rgb, surface: Rgb, theme: "light" | "dark"): Rgb {
  if (contrast(toHex(background), toHex(surface)) >= MIN_EDGE) return background;
  return toward(background, theme === "light" ? 0 : 255, theme === "light" ? 0.07 : 0.09);
}

export interface LabelColours {
  /** Each a `light-dark()` value, so the pill follows the theme. */
  color: string;
  backgroundColor: string;
}

export interface ThemeColours {
  text: string;
  background: string;
}

/** The pill's text and background in one theme. */
export function themeColours(hex: string, theme: "light" | "dark"): ThemeColours {
  const rgb = parse(hex) ?? NEUTRAL;
  const surface = parse(SURFACES[theme]) ?? NEUTRAL;
  const background = visible(mix(rgb, surface, TINT[theme]), surface, theme);
  const text = readable(rgb, background, theme === "light" ? 0 : 255);
  return { text: toHex(text), background: toHex(background) };
}

/** The pill's colours for both themes, for its `style`. */
export function labelColours(hex: string): LabelColours {
  const light = themeColours(hex, "light");
  const dark = themeColours(hex, "dark");
  return {
    color: `light-dark(${light.text}, ${dark.text})`,
    backgroundColor: `light-dark(${light.background}, ${dark.background})`,
  };
}
