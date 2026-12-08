// The reviewer picker, under "Run reviewers": a row per installed reviewer, with what it would cover
// before anything is spent, or why it can't run. Its keys are in the registry.
import type { ReviewerInfo, ReviewerLimit } from "@okaybox/contracts";

import { useEffect, useRef, type KeyboardEvent } from "react";

import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Kbd } from "../ui/Kbd.tsx";
import { overlay } from "../keyboard/overlay.ts";
import { bindingOf } from "../keyboard/registry.ts";
import pr from "../pr/PullRequest.module.css";
import { useFocusBack } from "../useFocusBack.ts";
import { coverageLine, namesOf } from "./format.ts";
import styles from "./Review.module.css";
import { review } from "./session.ts";
import { canChoose, chosenIn, installedIn, type ReviewView } from "./view.ts";
import { tip } from "../ui/tip.ts";

/** Takes focus and comes into view when it opens. A press outside closes it. */
function usePopover() {
  const ref = useRef<HTMLDivElement>(null);
  useFocusBack();
  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.scrollIntoView({ block: "nearest" });
    const onPress = ({ target }: PointerEvent) => {
      const inside = target instanceof Element && target.closest("[data-part=picker]");
      // The command palette can open over it, to choose a reviewer from there.
      if (!inside && !overlay.isOpen()) review.closePicker();
    };
    document.addEventListener("pointerdown", onPress);
    return () => document.removeEventListener("pointerdown", onPress);
  }, []);
  return ref;
}

function SignIn({ command }: { command: string | undefined }) {
  if (!command) return <>Sign in to it in a terminal, then open this again.</>;
  return (
    <>
      Run <code>{command}</code> in a terminal, then open this again.
    </>
  );
}

/**
 * What the reviewer can't see on this machine, with a link to the fix. Outside the checkbox, whose
 * children a screen reader reads as plain text, so the link stays a link.
 */
function Limit({ id, limit }: { id: string; limit: ReviewerLimit }) {
  return (
    <p id={id} className={styles.limit}>
      {limit.message}{" "}
      {limit.helpUrl ? (
        <a className={pr.link} href={limit.helpUrl} target="_blank" rel="noreferrer">
          How to fix it
        </a>
      ) : null}
    </p>
  );
}

function State({ view, reviewer }: { view: ReviewView; reviewer: ReviewerInfo }) {
  if (!reviewer.signedIn) return <SignIn command={reviewer.signInCommand} />;
  if (!canChoose(view, reviewer)) return <>Running now</>;
  return <>{coverageLine(view.choice?.coverage ?? null)}</>;
}

/** The reviewer's name, with a badge for each thing that holds it back. */
function Name({ reviewer }: { reviewer: ReviewerInfo }) {
  const badges = [reviewer.signedIn ? null : "Signed out", reviewer.limit?.label ?? null];
  return (
    <div className={styles.name}>
      {reviewer.label}
      {badges.map((badge) =>
        badge === null ? null : (
          <Badge key={badge} tone="warning">
            {badge}
          </Badge>
        ),
      )}
    </div>
  );
}

/** Not a button, so Enter on a focused row runs the reviewers instead of toggling it. */
function Row({ view, reviewer, slot }: { view: ReviewView; reviewer: ReviewerInfo; slot: number }) {
  const enabled = canChoose(view, reviewer);
  const toggle = () => {
    if (enabled) review.toggleReviewer(reviewer.id);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== " ") return;
    event.preventDefault();
    toggle();
  };
  const limitId = `reviewer-limit-${slot}`;
  const checked = chosenIn(view).includes(reviewer.id);
  return (
    <div className={styles.option}>
      <div
        className={styles.pick}
        role="checkbox"
        aria-checked={checked}
        aria-disabled={!enabled}
        aria-describedby={reviewer.limit ? limitId : undefined}
        tabIndex={0}
        onClick={toggle}
        onKeyDown={onKeyDown}
      >
        <span className={styles.box} aria-hidden="true">
          {checked ? <Icon name="check" size={14} /> : null}
        </span>
        <div>
          <Name reviewer={reviewer} />
          <div className={styles.state}>
            <State view={view} reviewer={reviewer} />
          </div>
        </div>
        <Kbd binding={enabled ? bindingOf(`reviewers.choose.${slot + 1}`) : undefined} />
      </div>
      {reviewer.limit ? <Limit id={limitId} limit={reviewer.limit} /> : null}
    </div>
  );
}

/** Why there are no rows: still asking, every reviewer is off, or none is installed. */
function NoRows({ view }: { view: ReviewView }) {
  if (view.choice?.reviewers.length === 0) {
    return (
      <p className={styles.note}>
        Every reviewer is turned off. Turn one on in Settings → Reviewers.
      </p>
    );
  }
  if (view.choice) {
    const names = namesOf(view.choice.reviewers.map(({ label }) => label));
    return (
      <p className={styles.note}>
        okaybox runs {names}, and found none installed. Install one, then open this again.
      </p>
    );
  }
  return view.error ? null : <p className={styles.note}>Checking which reviewers can run…</p>;
}

/** Off, saying why, until a reviewer is chosen, and while the run starts. */
function Run({ view }: { view: ReviewView }) {
  const why = chosenIn(view).length === 0 ? "Choose a reviewer first." : null;
  const ready = why === null && view.picker?.starting === false;
  return (
    <Button
      variant="primary"
      aria-disabled={!ready}
      {...tip("Run", "reviewers.start", why)}
      shortcut={bindingOf("reviewers.start")}
      onClick={() => void review.run()}
    >
      Run
    </Button>
  );
}

export function Picker({ view }: { view: ReviewView }) {
  const ref = usePopover();
  const rows = installedIn(view);
  return (
    <div ref={ref} className={styles.picker} role="dialog" aria-label="Run reviewers" tabIndex={-1}>
      {rows.map((reviewer, slot) => (
        <Row key={reviewer.id} view={view} reviewer={reviewer} slot={slot} />
      ))}
      {rows.length === 0 ? <NoRows view={view} /> : null}
      {view.error ? (
        <p className={`${styles.note} ${styles.bad}`} role="alert">
          {view.error}
        </p>
      ) : null}
      <div className={styles.pickerBar}>
        <span className={pr.subtle}>Uses your own subscription</span>
        <Run view={view} />
      </div>
    </div>
  );
}
