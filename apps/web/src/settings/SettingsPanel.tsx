// Settings' main area: the selected section.
import type { AuthState } from "@okaybox/contracts";
import type { ReactNode } from "react";

import { LinkButton } from "../ui/LinkButton.tsx";
import { AppearanceSection } from "./AppearanceSection.tsx";
import { GitHubSection } from "./GitHubSection.tsx";
import { KeyboardSection } from "./KeyboardSection.tsx";
import { PrivacySection } from "./PrivacySection.tsx";
import { ReviewersSection } from "./ReviewersSection.tsx";
import styles from "./Settings.module.css";
import { useSettingsView } from "./session.ts";
import { SECTIONS, type SectionId } from "./settingsModel.ts";

type Account = Extract<AuthState, { status: "signed-in" }>;

function About() {
  return (
    <>
      <p className={styles.note}>One inbox for every pull request waiting on your review.</p>
      <ul className={styles.list}>
        <li className={styles.row}>
          <div className={styles.rowText}>
            <span className={styles.rowTitle}>Version</span>
            <span className={styles.rowDetail}>
              okaybox {window.okaybox.version} for{" "}
              {window.okaybox.platform === "darwin" ? "macOS" : "Linux"}
            </span>
          </div>
        </li>
        <li className={styles.row}>
          <div className={styles.rowText}>
            <span className={styles.rowTitle}>Source</span>
            <span className={styles.rowDetail}>MIT licensed</span>
          </div>
          <LinkButton href="https://github.com/adityapradhan10/okaybox" external>
            Source on GitHub
          </LinkButton>
        </li>
      </ul>
    </>
  );
}

interface SectionProps {
  account: Account;
  busy: boolean;
}

const SECTION_VIEWS: Record<SectionId, (props: SectionProps) => ReactNode> = {
  appearance: () => <AppearanceSection />,
  github: (props) => <GitHubSection {...props} />,
  reviewers: () => <ReviewersSection />,
  keyboard: () => <KeyboardSection />,
  privacy: () => <PrivacySection />,
  about: () => <About />,
};

export function SettingsPanel({ account, busy }: { account: Account; busy: boolean }) {
  const { section } = useSettingsView();
  const label = SECTIONS.find((s) => s.id === section)?.label;
  return (
    <div className={styles.panel}>
      <div className={styles.content}>
        <h1 className={styles.title}>{label}</h1>
        {SECTION_VIEWS[section]({ account, busy })}
      </div>
    </div>
  );
}
