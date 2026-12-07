// Copying a branch name or a commit SHA, from a button or a key. The last thing copied shows a
// check on its button for a moment.
import { createStore } from "../store.ts";

const SHOWN_MS = 1500;

/** The text copied in the last moment, or null. */
export const copied = createStore<string | null>(null);

let timer: ReturnType<typeof setTimeout> | undefined;

export async function copyText(text: string): Promise<void> {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return; // The window lost focus: nothing was copied, so nothing says it was.
  }
  copied.set(text);
  clearTimeout(timer);
  timer = setTimeout(() => copied.set(null), SHOWN_MS);
}
