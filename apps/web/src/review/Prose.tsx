// A reviewer's text: plain, with its `code` spans as code and its suggestions as small diffs. Nothing
// in it becomes a link or markup, since it can repeat what a PR's author wrote.
import { suggestionDiff, textParts } from "@okaybox/shared";

import { codeSpans } from "./format.ts";
import styles from "./Review.module.css";

export const Prose = ({ text }: { text: string }) =>
  codeSpans(text).map((piece, i) => (i % 2 === 1 ? <code key={i}>{piece}</code> : piece));

const SIGN = { same: " ", deleted: "−", added: "+" } as const;

function Suggestion({ before, code }: { before: readonly string[]; code: string }) {
  return (
    <pre className={styles.suggestion} aria-label="Suggested change" tabIndex={0}>
      {suggestionDiff(before, code).map(({ kind, text }, i) => (
        <span key={i} data-kind={kind}>
          {`${SIGN[kind]} ${text}\n`}
        </span>
      ))}
    </pre>
  );
}

/** A draft's whole text. `lines` is the code it's on, which a suggestion replaces. */
export const DraftBody = ({ text, lines }: { text: string; lines: readonly string[] }) =>
  textParts(text).map((part, i) => {
    if (part.kind === "suggestion") return <Suggestion key={i} before={lines} code={part.text} />;
    const said = part.text.trim();
    return said ? (
      <p key={i} className={styles.body}>
        <Prose text={said} />
      </p>
    ) : null;
  });
