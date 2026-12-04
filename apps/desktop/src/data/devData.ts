// Where a dev run (`pnpm dev`) keeps its data: beside the installed app's folder, never in it.

/**
 * `okaybox-dev` for the first dev run, `okaybox-dev-2` for a second checkout's run at the same time,
 * and so on. Two apps can't share a folder: it holds the single-instance lock and the checkouts.
 */
export function devUserData(userData: string, instance: string | undefined): string {
  const n = Number(instance);
  return Number.isInteger(n) && n > 1 ? `${userData}-dev-${n}` : `${userData}-dev`;
}
