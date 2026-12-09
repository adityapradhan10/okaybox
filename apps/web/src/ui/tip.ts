// A hover tooltip, as attributes any element takes: `{...tip("Refresh", "inbox.refresh")}`. The app's
// one tooltip (Tooltips.tsx) reads them and draws the label, the action's current key as caps, and an
// optional note under them, such as why a control is off. Never the `title` attribute: the browser
// would draw its own box beside ours.

export interface TipAttrs {
  "data-tip"?: string;
  /** The registry action whose current key the tooltip shows. */
  "data-tip-action"?: string;
  "data-tip-note"?: string;
}

/** The attributes for a tooltip; none for an empty label, so nothing shows. */
export function tip(
  label: string | null | undefined,
  action?: string | undefined,
  note?: string | null | undefined,
): TipAttrs {
  if (!label) return {};
  return {
    "data-tip": label,
    ...(action ? { "data-tip-action": action } : {}),
    ...(note ? { "data-tip-note": note } : {}),
  };
}
