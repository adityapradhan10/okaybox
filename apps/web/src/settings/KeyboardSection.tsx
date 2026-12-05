// Settings → Keyboard: every action with its key. Change a key, turn it off, or
// put the default back, for one action or all of them.
import { useRef, useState, type KeyboardEvent } from "react";

import { readKey, takenBy, type Recorded } from "../keyboard/bindings.ts";
import type { Action } from "../keyboard/dispatch.ts";
import { Button } from "../ui/Button.tsx";
import { Kbd } from "../ui/Kbd.tsx";
import { SectionHeader } from "../ui/SectionHeader.tsx";
import { actions, bindingOf, byScope, labelOf } from "../keyboard/registry.ts";
import { bindings, mac, useBindings } from "../keyboard/session.ts";
import styles from "./Settings.module.css";

const PROMPT = "Press a new key. Esc cancels.";
const UNUSABLE = "That key can't be used. Try another, or Esc to cancel.";

/** Why an action can't have this key, or null when it can. */
function refusal(action: Action, binding: string): string | null {
  const { changed } = bindings.store.get();
  const holder = takenBy({ actions, changed, mac }, action, binding);
  return holder ? `${labelOf(binding)} is taken by “${holder.title}”.` : null;
}

/** One action's recording state and what its buttons do. */
function useRow(action: Action) {
  const [recording, setRecording] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** The key that just changed this row may still be down. Its repeats do nothing more. */
  const held = useRef(false);
  const isHeld = (event: KeyboardEvent) => {
    if (!event.repeat) held.current = false;
    return held.current;
  };

  const show = (isRecording: boolean, text: string | null) => {
    setRecording(isRecording);
    setNote(text);
  };

  const record = (binding: string) => {
    const refused = refusal(action, binding);
    if (refused) return setNote(`${refused} Try another, or Esc to cancel.`);
    show(false, null);
    held.current = true;
    void bindings.change(action, binding);
  };

  const take = (key: Recorded) => {
    if (key.kind === "key") record(key.binding);
    else if (key.kind === "cancel") show(false, null);
    else if (key.kind === "unusable") setNote(UNUSABLE);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!isHeld(event) && !recording) return;
    // Neither okaybox's own keys nor the app menu's run while recording.
    event.stopPropagation();
    const key = readKey(event.nativeEvent);
    if (key.kind === "leave") return;
    event.preventDefault();
    take(key);
  };

  return {
    recording,
    note,
    onKeyDown,
    toggle: () => show(!recording, recording ? null : PROMPT),
    /** Leaving the key stops recording and takes the message away. */
    leave: () => show(false, null),
    turnOff() {
      held.current = true;
      setNote(null);
      void bindings.change(action, null);
    },
    reset() {
      held.current = true;
      const refused = (action.keys ?? []).map((key) => refusal(action, key)).find(Boolean);
      setNote(refused ?? null);
      if (!refused) void bindings.reset(action.id);
    },
  };
}

function KeyButtonText({ recording, binding }: { recording: boolean; binding?: string }) {
  if (recording) return "Press a key";
  return binding ? <Kbd binding={binding} /> : "No key";
}

function RowText({ title, note }: { title: string; note: string | null }) {
  return (
    <div className={styles.rowText}>
      <span className={styles.rowTitle}>{title}</span>
      {note ? (
        <span className={styles.rowDetail} role="alert">
          {note}
        </span>
      ) : null}
    </div>
  );
}

function KeyRow({ action, changed }: { action: Action; changed: boolean }) {
  const row = useRow(action);
  const keyButton = useRef<HTMLButtonElement>(null);
  const binding = bindingOf(action.id);
  /** "Turn off" and "Reset" go away once used, so focus moves to the key. */
  const thenFocusKey = (run: () => void) => () => {
    run();
    keyButton.current?.focus();
  };
  return (
    <li className={`${styles.row} ${styles.keyRow}`}>
      <RowText title={action.title} note={row.note} />
      {changed ? (
        <Button aria-label={`Reset the key for ${action.title}`} onClick={thenFocusKey(row.reset)}>
          Reset
        </Button>
      ) : null}
      {binding ? (
        <Button
          aria-label={`Turn off the key for ${action.title}`}
          onClick={thenFocusKey(row.turnOff)}
        >
          Turn off
        </Button>
      ) : null}
      <Button
        ref={keyButton}
        className={styles.keyButton}
        aria-label={`${binding ? labelOf(binding) : "No key"}. Change the key for ${action.title}`}
        aria-pressed={row.recording}
        onClick={row.toggle}
        onKeyDown={row.onKeyDown}
        onBlur={row.leave}
      >
        <KeyButtonText recording={row.recording} {...(binding ? { binding } : {})} />
      </Button>
    </li>
  );
}

export function KeyboardSection() {
  const { changed, error } = useBindings();
  return (
    <>
      <div className={styles.headingRow}>
        <p className={styles.note}>
          Pick a key to change it. An action without a key stays in the command palette.
        </p>
        <Button onClick={() => void bindings.resetAll()}>Reset all</Button>
      </div>
      {error ? (
        <p className={styles.note} role="alert">
          Your keys work now but weren't saved, so they'll be lost when okaybox closes. {error}
        </p>
      ) : null}
      {byScope(actions).map((group) => (
        <section key={group.name} className={styles.keyGroup}>
          <SectionHeader flush title={group.name} />
          <ul className={styles.list}>
            {group.actions.map((action) => (
              <KeyRow key={action.id} action={action} changed={action.id in changed} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
