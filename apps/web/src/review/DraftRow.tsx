// A draft's row, in the drafts list or inline in the diff: it takes focus when the keys move to it
// there, and becomes the current draft when anything in it gets focus.
import { useEffect, useRef, type ReactNode } from "react";

import styles from "./Review.module.css";
import { review } from "./session.ts";
import type { Place } from "./view.ts";

export interface RowState {
  /** The draft the keys act on. */
  current: boolean;
  /** Set when this row should take focus. */
  focus: { id: string; place: Place } | null;
}

interface Props extends RowState {
  id: string;
  place: Place;
  /** The GitHub thread `o` opens from here. */
  threadUrl?: string | undefined;
  children: ReactNode;
}

/**
 * Focus requests already taken. The diff draws only the rows on screen, so a row can mount long
 * after the request, and it mustn't take focus back then.
 */
const taken = new WeakSet<object>();

/** Focus goes to the draft's text while it's being edited. */
function bringTo(row: HTMLElement) {
  (row.querySelector("textarea") ?? row).focus({ preventScroll: true });
  row.scrollIntoView({ block: "nearest" });
}

/** Takes focus once when `focus` asks for it here. */
export function useFocusFrom<T extends HTMLElement>(
  focus: RowState["focus"],
  place: Place,
  bring: (el: T) => void,
) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!focus || focus.place !== place || taken.has(focus) || !ref.current) return;
    taken.add(focus);
    bring(ref.current);
  }, [focus, place, bring]);
  return ref;
}

export function DraftRow({ id, place, current, focus, threadUrl, children }: Props) {
  const ref = useFocusFrom<HTMLDivElement>(focus, place, bringTo);
  return (
    <div
      ref={ref}
      className={styles.draft}
      role={place === "list" ? "listitem" : "group"}
      aria-label={place === "diff" ? "Draft" : undefined}
      aria-current={current}
      tabIndex={-1}
      data-scope={threadUrl ? "thread" : undefined}
      data-url={threadUrl}
      data-draft={id}
      data-place={place}
      onFocus={() => review.select(id, place)}
    >
      {children}
    </div>
  );
}
