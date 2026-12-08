// A draft's text while the viewer edits it, its suggestion block included.
import { Button } from "../ui/Button.tsx";
import { TextArea } from "../ui/TextArea.tsx";
import styles from "./Review.module.css";
import { review } from "./session.ts";
import { tip } from "../ui/tip.ts";

export function Editor({ id, title, text }: { id: string; title: string; text: string }) {
  const onThis = (act: () => unknown) => () => {
    review.select(id);
    act();
  };
  return (
    <div className={styles.editor} data-scope="editor">
      <TextArea
        aria-label={`Text of the draft: ${title}`}
        value={text}
        onChange={(event) => review.write(id, event.target.value)}
      />
      <span className={styles.actions}>
        <Button
          variant="ghost"
          {...tip("Cancel", "drafts.cancelEdit")}
          onClick={onThis(review.cancelEdit)}
        >
          Cancel
        </Button>
        <Button
          aria-disabled={text.trim() === ""}
          {...tip(
            "Save",
            "drafts.saveEdit",
            text.trim() === "" ? "Write the draft's text first." : null,
          )}
          onClick={onThis(review.saveEdit)}
        >
          Save
        </Button>
      </span>
    </div>
  );
}
