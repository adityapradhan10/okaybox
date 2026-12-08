// Less AI noise: matching findings, recognising discarded ones, moving drafts and ordering them.
// See docs/internals/03_reviewers.md#matching-findings.

export { isSendable, missingFrom } from "./post.ts";
export { anchors, fingerprint, hiddenBy, type DiscardFingerprint } from "./discard.ts";
export { foldIntoDrafts, groupRun, matchIn, type ReviewerFinding } from "./group.ts";
export { lineHashes, moveDraft, sideLines, type Anchored } from "./move.ts";
export { compareDrafts, higherSeverity, type Ordered, type Severity } from "./order.ts";
export { draftText, suggestionDiff, textParts, type ChangedLine } from "./suggestion.ts";
export { textSim, type Finding, type Side } from "./similarity.ts";
export { discardRate, RATE_MIN, RATE_WINDOW, type Decided, type DiscardRate } from "./rate.ts";
