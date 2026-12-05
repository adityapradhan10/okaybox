// Settings' sidebar: back to the inbox, then the sections. Its "settings" scope
// makes ↑ and ↓ move between sections while focus is on them.
import { useLayoutEffect, useRef } from "react";

import { Icon, type IconName } from "../ui/Icon.tsx";
import styles from "./Settings.module.css";
import { settings, useSettingsView } from "./session.ts";
import { SECTIONS, type SectionId } from "./settingsModel.ts";
import { tip } from "../ui/tip.ts";

const ICONS: Record<SectionId, IconName> = {
  appearance: "palette",
  github: "pullRequest",
  reviewers: "bot",
  keyboard: "keyboard",
  privacy: "shieldCheck",
  about: "info",
};

export function SettingsNav() {
  const { section, clear } = useSettingsView();
  const asking = clear !== null;
  const selected = useRef<HTMLButtonElement>(null);
  // Focus follows the selection, and comes back here when the "Clear local data" question goes
  // away. A layout effect, so a panel that takes focus itself still wins.
  useLayoutEffect(() => selected.current?.focus(), [section, asking]);
  return (
    <div className={styles.navWrap}>
      <button
        type="button"
        className={styles.back}
        {...tip("Back to inbox", "settings.close")}
        onClick={settings.close}
      >
        <Icon name="arrowLeft" /> Back to inbox
      </button>
      <span className={styles.caption}>Settings</span>
      <nav className={styles.nav} aria-label="Settings sections" data-scope="settings">
        {SECTIONS.map(({ id, label }) => (
          <button
            key={id}
            ref={id === section ? selected : undefined}
            type="button"
            className={styles.section}
            aria-current={id === section ? "page" : undefined}
            onClick={() => settings.open(id)}
          >
            <Icon name={ICONS[id]} />
            {label}
          </button>
        ))}
      </nav>
    </div>
  );
}
