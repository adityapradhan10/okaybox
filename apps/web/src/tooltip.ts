// Where a tooltip goes: centred under the control it names, above it when there's no room below,
// and always inside the window.

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Size {
  width: number;
  height: number;
}

/** The gap between a control and its tooltip, and between a tooltip and the window's edge. */
const GAP = 6;

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

/** The tooltip's top-left corner, in window coordinates. */
export function place(control: Rect, tip: Size, window: Size): { left: number; top: number } {
  const below = control.top + control.height + GAP;
  const fitsBelow = below + tip.height + GAP <= window.height;
  const top = fitsBelow ? below : control.top - GAP - tip.height;
  const left = control.left + control.width / 2 - tip.width / 2;
  return {
    left: clamp(left, GAP, window.width - GAP - tip.width),
    top: clamp(top, GAP, window.height - GAP - tip.height),
  };
}
