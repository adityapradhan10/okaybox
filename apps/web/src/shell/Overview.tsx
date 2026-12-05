// The main area with no PR selected: a calm line pointing at the sidebar, with how many PRs wait on
// the viewer's review, or "You're all caught up".
import type { Inbox } from "@okaybox/contracts";

import { requestCount } from "../inbox/format.ts";
import { inbox as model } from "../inbox/session.ts";
import { Button } from "../ui/Button.tsx";
import styles from "./Shell.module.css";
import { tip } from "../ui/tip.ts";

function CaughtUp() {
  return (
    <div className={styles.overview}>
      <h1 className={styles.title}>You're all caught up.</h1>
      <p className={styles.overviewLead}>No pull requests are waiting on your review.</p>
      <Button
        className={styles.button}
        {...tip("Check now", "inbox.refresh")}
        onClick={() => void model.refresh()}
      >
        Check now
      </Button>
    </div>
  );
}

/** "3 are waiting on your review.", counting only review requests. */
function waiting(count: number): string {
  if (count === 0) return "None is waiting on your review.";
  return `${count} ${count === 1 ? "is" : "are"} waiting on your review.`;
}

export function Overview({ inbox }: { inbox: Inbox | null }) {
  if (!inbox || inbox.refreshedAt === null) return null;
  if (inbox.items.length === 0) return <CaughtUp />;
  return (
    <div className={styles.overview}>
      <h1 className={styles.title}>Pick a pull request from the sidebar.</h1>
      <p className={styles.overviewLead}>{waiting(requestCount(inbox))}</p>
    </div>
  );
}
