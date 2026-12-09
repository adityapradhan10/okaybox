// The gallery's colour roles and text styles, read straight from the tokens.
import styles from "./Gallery.module.css";

const COLOURS = [
  "--bg-chrome",
  "--bg-raised",
  "--bg-popover",
  "--bg-sunken",
  "--bg-input",
  "--bg-control",
  "--bg-hover",
  "--bg-active",
  "--bg-neutral",
  "--bg-selected",
  "--border",
  "--border-control",
  "--border-input",
  "--fg",
  "--fg-secondary",
  "--fg-muted",
  "--fg-disabled",
  "--fg-accent",
  "--accent",
  "--focus",
  "--success",
  "--warning",
  "--danger",
  "--info",
] as const;

export function Swatches() {
  return (
    <div className={styles.swatches}>
      {COLOURS.map((name) => (
        <div key={name} className={styles.swatch}>
          <span className={styles.chip} style={{ background: `var(${name})` }} />
          <code>{name}</code>
        </div>
      ))}
    </div>
  );
}

const TYPE = [
  ["--type-heading", "Heading 16"],
  ["--type-title", "Title 14"],
  ["--type-label", "Label 13 medium"],
  ["--type-body", "Body 13: the review reads at this size."],
  ["--type-small", "Small 12: times, counts, paths"],
  ["--type-caption", "Caption 11"],
  ["--type-code", "const code = 12; // => != === -> <= no ligatures"],
] as const;

export function Type() {
  return (
    <div className={styles.stack}>
      {TYPE.map(([token, sample]) => (
        <span key={token} style={{ font: `var(${token})` }}>
          {sample}
        </span>
      ))}
    </div>
  );
}
