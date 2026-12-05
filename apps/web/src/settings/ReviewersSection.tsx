// Settings → Reviewers: the reviewers in a list, each with its version, its state and its on/off
// switch, and the chosen one's details beside it: how to fix what's missing, what it can't see here,
// and how often the viewer discards its drafts. Names, versions and states come from main; nothing
// here knows which reviewers exist. ↑ and ↓ move through the list; Tab reaches each switch.
import type { DiscardRate, ReviewerLimit, ReviewerStatus } from "@okaybox/contracts";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { useNow } from "../useNow.ts";
import { Button } from "../ui/Button.tsx";
import { Icon } from "../ui/Icon.tsx";
import { SectionHeader } from "../ui/SectionHeader.tsx";
import { Switch } from "../ui/Switch.tsx";
import { checkedLine, discardLine, reviewerState, statusLine } from "./reviewersModel.ts";
import styles from "./Settings.module.css";
import { reviewerSettings, useReviewerSettings } from "./session.ts";
import { tip } from "../ui/tip.ts";

const STEP: Record<string, number> = { ArrowDown: 1, ArrowUp: -1 };

function Toggle({ reviewer, slot }: { reviewer: ReviewerStatus; slot: number }) {
  return (
    <Switch
      checked={reviewer.enabled}
      label={`${reviewer.label} in the reviewer picker`}
      tip={tip(
        reviewer.enabled ? `Turn ${reviewer.label} off` : `Turn ${reviewer.label} on`,
        `settings.reviewers.toggle.${slot + 1}`,
      )}
      onChange={() => void reviewerSettings.toggle(reviewer.id)}
    />
  );
}

interface ListProps {
  reviewers: ReviewerStatus[];
  chosen: string;
  onChoose(id: string): void;
}

/** The version beside a reviewer's name, in mono, when main knows it. */
const Version = ({ reviewer }: { reviewer: ReviewerStatus }) =>
  reviewer.version ? <span className={styles.version}>{reviewer.version}</span> : null;

/** The row's name: its mark, name, version and state. Pressing it chooses the reviewer. */
function Choose({
  reviewer,
  chosen,
  onChoose,
  onKeyDown,
}: {
  reviewer: ReviewerStatus;
  chosen: boolean;
  onChoose(): void;
  onKeyDown(event: KeyboardEvent): void;
}) {
  const held = !reviewerState(reviewer).ready || reviewer.limit !== undefined;
  return (
    <button
      type="button"
      className={styles.choose}
      data-part="choose"
      aria-current={chosen ? "true" : undefined}
      onClick={onChoose}
      onKeyDown={onKeyDown}
    >
      <Icon name="bot" />
      <span className={styles.reviewerText}>
        <span className={styles.reviewerName}>
          {reviewer.label}
          <Version reviewer={reviewer} />
        </span>
        <span className={styles.reviewerState} data-warn={held}>
          {statusLine(reviewer)}
        </span>
      </span>
    </button>
  );
}

/** The reviewers, one row each. The row's name chooses it; ↑ and ↓ choose the next one. */
function List({ reviewers, chosen, onChoose }: ListProps) {
  const list = useRef<HTMLUListElement>(null);
  const onKeyDown = (event: KeyboardEvent, slot: number) => {
    const step = STEP[event.key];
    if (step === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    const next = reviewers[slot + step];
    if (!next) return;
    onChoose(next.id);
    list.current?.querySelectorAll<HTMLElement>("[data-part=choose]")[slot + step]?.focus();
  };
  return (
    <ul ref={list} className={styles.paneList} aria-label="Reviewers">
      {reviewers.map((reviewer, slot) => (
        <li
          key={reviewer.id}
          className={styles.reviewer}
          data-selected={reviewer.id === chosen}
          data-off={!reviewer.enabled}
        >
          <Choose
            reviewer={reviewer}
            chosen={reviewer.id === chosen}
            onChoose={() => onChoose(reviewer.id)}
            onKeyDown={(event) => onKeyDown(event, slot)}
          />
          <Toggle reviewer={reviewer} slot={slot} />
        </li>
      ))}
    </ul>
  );
}

/** The chosen reviewer's state, and the command that fixes what's missing. */
function Status({ reviewer }: { reviewer: ReviewerStatus }) {
  const { status, fix, ready } = reviewerState(reviewer);
  return (
    <Fact title="Status">
      <span data-warn={!ready}>{status}.</span>
      {fix ? (
        <>
          {" "}
          {fix.before} <code>{fix.command}</code> in a terminal, then check again.
        </>
      ) : null}
    </Fact>
  );
}

function Fact({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.fact}>
      <dt className={styles.factTitle}>{title}</dt>
      <dd className={styles.factText}>{children}</dd>
    </div>
  );
}

/** What holds the reviewer back on this machine, and where the fix is. */
function Limit({ limit }: { limit: ReviewerLimit }) {
  return (
    <Fact title={limit.label}>
      <span data-warn="true">{limit.message}</span>
      {limit.helpUrl ? (
        <>
          {" "}
          <a className={styles.link} href={limit.helpUrl} target="_blank" rel="noreferrer">
            How to fix it
          </a>
        </>
      ) : null}
    </Fact>
  );
}

const Discards = ({ discards }: { discards: DiscardRate | undefined }) => (
  <Fact title="Discarded drafts">
    {discards ? `${discardLine(discards)}.` : "Shown once you've decided on 10 of its drafts."}
  </Fact>
);

function Detail({ reviewer }: { reviewer: ReviewerStatus }) {
  return (
    <section className={styles.detail} aria-label={reviewer.label}>
      <header className={styles.detailHead}>
        <Icon name="bot" />
        <h3 className={styles.detailTitle}>{reviewer.label}</h3>
        <Version reviewer={reviewer} />
      </header>
      <dl className={styles.facts}>
        <Status reviewer={reviewer} />
        {reviewer.limit ? <Limit limit={reviewer.limit} /> : null}
        <Fact title="In the picker">
          {reviewer.enabled ? "On: it's offered when you run reviewers." : "Off: it's left out."}
        </Fact>
        <Discards discards={reviewer.discards} />
      </dl>
    </section>
  );
}

function CheckAgain({ checking, checkedAt }: { checking: boolean; checkedAt: number | null }) {
  const now = useNow(30_000);
  return (
    <>
      {checkedAt === null ? null : (
        <span className={styles.checked}>{checkedLine(checkedAt, now)}</span>
      )}
      <Button
        variant="ghost"
        size="sm"
        icon="refresh"
        loading={checking}
        {...tip("Check again", "settings.reviewers.check")}
        onClick={() => void reviewerSettings.check()}
      >
        Check again
      </Button>
    </>
  );
}

function Panes({ reviewers }: { reviewers: ReviewerStatus[] }) {
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = reviewers.find((r) => r.id === picked) ?? reviewers[0];
  if (!chosen) return <p className={styles.note}>okaybox found no reviewers to run.</p>;
  return (
    <div className={styles.panes}>
      <List reviewers={reviewers} chosen={chosen.id} onChoose={setPicked} />
      <Detail reviewer={chosen} />
    </div>
  );
}

export function ReviewersSection() {
  const { reviewers, checking, checkedAt, error } = useReviewerSettings();
  useEffect(() => void reviewerSettings.check(), []);
  return (
    <>
      <p className={styles.note}>
        okaybox runs the reviewer CLIs you already have, on your own subscriptions. Turning one off
        leaves it out of the picker. How often you discard a reviewer&apos;s drafts is worked out
        from the drafts on this machine and never leaves it.
      </p>
      <SectionHeader
        flush
        title="Reviewer CLIs"
        actions={<CheckAgain checking={checking} checkedAt={checkedAt} />}
      />
      {error ? (
        <p className={styles.note} role="alert">
          {error}
        </p>
      ) : null}
      {reviewers ? (
        <Panes reviewers={reviewers} />
      ) : error ? null : (
        <p className={styles.note}>Checking reviewers…</p>
      )}
    </>
  );
}
