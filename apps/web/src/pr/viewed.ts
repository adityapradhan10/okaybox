// Sends viewed marks to GitHub one at a time, in the order the viewer made them,
// so pressing `m` twice ends where they left it. A mark shows at once; once a
// file's last request settles, the file shows what GitHub has.
import type { PullRequestRef, Result } from "@okaybox/contracts";

export interface ViewedFile {
  ref: PullRequestRef;
  path: string;
}

interface Deps {
  send(file: ViewedFile, viewed: boolean): Promise<Result<void>>;
  /** Shows the file viewed or not. */
  show(file: ViewedFile, viewed: boolean): void;
  failed(file: ViewedFile, viewed: boolean, message: string): void;
}

export interface ViewedSync {
  /** Marks the file, which shows as `was` now. Resolves once GitHub answered. */
  set(file: ViewedFile, viewed: boolean, was: boolean): Promise<void>;
  /** Drops marks not sent yet, for a new viewer. */
  reset(): void;
}

const keyOf = ({ ref, path }: ViewedFile) => `${ref.owner}/${ref.repo}#${ref.number} ${path}`;

export function createViewedSync(deps: Deps): ViewedSync {
  /** Per file with requests waiting: what GitHub has, and how many are waiting. */
  const waiting = new Map<string, { confirmed: boolean; queued: number }>();
  let queue = Promise.resolve();
  let generation = 0;

  return {
    set(file, viewed, was) {
      const key = keyOf(file);
      const entry = waiting.get(key) ?? { confirmed: was, queued: 0 };
      waiting.set(key, entry);
      entry.queued += 1;
      deps.show(file, viewed);
      const at = generation;
      queue = queue.then(async () => {
        if (at !== generation) return;
        const result = await deps.send(file, viewed);
        if (at !== generation) return;
        entry.queued -= 1;
        if (result.ok) entry.confirmed = viewed;
        else deps.failed(file, viewed, result.error.message);
        if (entry.queued > 0) return;
        waiting.delete(key);
        deps.show(file, entry.confirmed);
      });
      return queue;
    },
    reset() {
      generation += 1;
      waiting.clear();
    },
  };
}
