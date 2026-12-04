// Runs reads and writes under userData one at a time, in order, so a setting is
// never lost to another write and nothing comes back after "Clear local data".

export type WriteQueue = <T>(work: () => Promise<T>) => Promise<T>;

export function createWriteQueue(): WriteQueue {
  // Never rejects: one failed write doesn't stop the next.
  let last: Promise<unknown> = Promise.resolve();
  return (work) => {
    const next = last.then(work);
    last = next.catch(() => undefined);
    return next;
  };
}
