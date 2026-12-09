// Who closes a dialog on Esc: the key registry, not the dialog. Esc is the viewer's binding for
// `overlay.close`, which they can change or turn off, so the dialog lets the key pass through to
// the dispatcher instead of closing itself. Pressing the scrim or a close button still closes it.

/** The part of Base UI's change details this reads. */
interface Change {
  reason: string;
  cancel(): void;
  allowPropagation(): void;
}

export function onDialogChange(open: boolean, change: Change, close: () => void): void {
  if (change.reason === "escape-key") {
    change.cancel();
    change.allowPropagation();
    return;
  }
  if (!open) close();
}
