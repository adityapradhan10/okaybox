// Why the PR or its diff didn't load, with a way to try again.
import { reloadPullRequest } from "../diff/session.ts";
import styles from "./PullRequest.module.css";
import { tip } from "../ui/tip.ts";

export function Problem({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p className={styles.notice} role="alert">
      {error}{" "}
      <button
        type="button"
        className={styles.link}
        {...tip("Try again", "pr.reload")}
        onClick={() => void reloadPullRequest()}
      >
        Try again
      </button>
    </p>
  );
}
