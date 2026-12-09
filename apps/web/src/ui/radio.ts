// Moving through a group of choices with the arrow keys (RadioCards).

/** How far each arrow key moves: right and down forward, left and up back. */
export const ARROW_STEP: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** The choice `step` away from `at` among `count`, wrapping at the ends. */
export const stepped = (count: number, at: number, step: number): number =>
  (((at + step) % count) + count) % count;
