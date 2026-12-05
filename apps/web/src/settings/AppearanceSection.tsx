// Settings → Appearance: the colour scheme, as three cards that each draw a small okaybox in it.
// Main applies the choice to the window and keeps it in settings.json.
import { THEMES, type Theme } from "@okaybox/contracts";

import { RadioCards } from "../ui/RadioCards.tsx";
import { SectionHeader } from "../ui/SectionHeader.tsx";
import styles from "./Settings.module.css";
import { theme as model, useTheme } from "./session.ts";
import { THEME_LABELS } from "./themeModel.ts";

/** A small window in one theme: the sidebar with the open row, a title, text and a button. */
function Window({ scheme }: { scheme: "light" | "dark" }) {
  return (
    <span className={styles.mini} data-theme={scheme}>
      <span className={styles.miniSide}>
        <span className={styles.miniRow} data-selected="true" />
        <span className={styles.miniRow} />
        <span className={styles.miniRow} />
      </span>
      <span className={styles.miniMain}>
        <span className={styles.miniTitle} />
        <span className={styles.miniLine} />
        <span className={styles.miniLine} data-short="true" />
        <span className={styles.miniBar}>
          <span className={styles.miniLine} data-short="true" />
          <span className={styles.miniDot} />
        </span>
      </span>
    </span>
  );
}

/** System draws both: light on the left half, dark on the right. */
function Picture({ scheme }: { scheme: Theme }) {
  if (scheme !== "system") return <Window scheme={scheme} />;
  return (
    <span className={styles.split}>
      <Window scheme="light" />
      <span className={styles.splitDark}>
        <Window scheme="dark" />
      </span>
    </span>
  );
}

export function AppearanceSection() {
  const { theme, error } = useTheme();
  return (
    <>
      <SectionHeader flush title="Color scheme" />
      <RadioCards
        label="Color scheme"
        options={THEMES.map((id) => ({
          value: id,
          label: THEME_LABELS[id],
          picture: <Picture scheme={id} />,
        }))}
        value={theme}
        onChange={(id) => void model.set(id)}
      />
      <p className={styles.note}>
        System follows your computer&apos;s light or dark setting as it changes.
      </p>
      {error ? (
        <p className={styles.note} role="alert">
          {error}
        </p>
      ) : null}
    </>
  );
}
