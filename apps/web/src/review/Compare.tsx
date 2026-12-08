// The compare view's parts: the tabs over the drafts list, who raised each draft as chips, and each
// reviewer's own wording of it.
import type { DraftComment } from "@okaybox/contracts";
import { draftText } from "@okaybox/shared";

import pr from "../pr/PullRequest.module.css";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Segmented } from "../ui/Segmented.tsx";
import { chipsOf, raisedBy, SEVERITY, severityTone } from "./format.ts";
import { DraftBody, Prose } from "./Prose.tsx";
import styles from "./Review.module.css";
import { review } from "./session.ts";
import { tabsIn, type ReviewView } from "./view.ts";
import { tip } from "../ui/tip.ts";

/** The compare view's tabs, each with its count, and its key in its tooltip. Tab and the keys move between them. */
export function Tabs({ view }: { view: ReviewView }) {
  return (
    <div className={styles.tabs}>
      <Segmented
        label="Compare reviewers"
        options={tabsIn(view).map(({ tab, label, count }, slot) => ({
          value: tab,
          label,
          detail: count,
          tip: tip(label, `compare.tab.${slot + 1}`),
        }))}
        value={view.tab ?? "all"}
        onChange={(tab) => review.showTab(tab)}
      />
    </div>
  );
}

/** Who raised it, as chips in the compare view. */
export function Credit({ draft, chips }: { draft: DraftComment; chips: boolean }) {
  if (!chips) return <span className={pr.subtle}>{raisedBy(draft)}</span>;
  return (
    <span className={styles.chips}>
      {chipsOf(draft).map((name) => (
        <Badge key={name}>{name}</Badge>
      ))}
    </span>
  );
}

/** Each reviewer's own title and text, as it said them. */
export function Wording({ draft }: { draft: DraftComment }) {
  if (draft.sources.length === 0) return null;
  return (
    <div className={styles.wording} aria-label="Each reviewer's wording">
      {draft.sources.map((source) => (
        <div key={source.reviewer} className={styles.source}>
          <div className={styles.draftTop}>
            <Badge>{source.label}</Badge>
            <Badge tone={severityTone(source.severity)}>{SEVERITY[source.severity]}</Badge>
            <span className={styles.draftTitle}>
              <Prose text={source.title} />
            </span>
          </div>
          <DraftBody text={draftText(source)} lines={draft.lines} />
        </div>
      ))}
    </div>
  );
}

/** Only in the compare view, and only on a draft a reviewer raised. */
export function WordingButton({
  draft,
  shown = null,
}: {
  draft: DraftComment;
  shown?: boolean | null | undefined;
}) {
  if (shown === null || draft.sources.length === 0) return null;
  const word = shown ? "Hide wording" : "Wording";
  return (
    <Button
      variant="ghost"
      aria-expanded={shown}
      {...tip(word, "drafts.wording")}
      onClick={() => review.toggleWording(draft.id)}
    >
      {word}
    </Button>
  );
}
