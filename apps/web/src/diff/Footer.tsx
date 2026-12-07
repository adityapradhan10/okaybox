// The line under the diff: buttons for moving by hunk and file. Their keys are in their tooltips.
import { actions } from "../keyboard/registry.ts";
import { Button } from "../ui/Button.tsx";
import type { IconName } from "../ui/Icon.tsx";
import { IconButton } from "../ui/IconButton.tsx";
import styles from "./Diff.module.css";
import { tip } from "../ui/tip.ts";

function ActionButton({ id, icon, label }: { id: string; icon?: IconName; label?: string }) {
  const action = actions.find((entry) => entry.id === id);
  if (!action) return null;
  const disabled = action.when?.() === false;
  if (icon) {
    return (
      <IconButton
        icon={icon}
        label={action.title}
        action={id}
        disabled={disabled}
        onClick={action.run}
      />
    );
  }
  return (
    <Button
      variant="ghost"
      size="sm"
      {...tip(action.title, id)}
      disabled={disabled}
      onClick={action.run}
    >
      {label ?? action.title}
    </Button>
  );
}

export function Footer() {
  return (
    <div className={styles.footer}>
      Hunk
      <ActionButton id="diff.nextHunk" icon="arrowDown" />
      <ActionButton id="diff.previousHunk" icon="arrowUp" />
      <span className={styles.group}>File</span>
      <ActionButton id="diff.nextFile" icon="arrowDown" />
      <ActionButton id="diff.previousFile" icon="arrowUp" />
      <span className={styles.end}>
        <ActionButton id="diff.focusFiles" label="Files" />
      </span>
    </div>
  );
}
