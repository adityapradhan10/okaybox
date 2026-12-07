// The app's one diff panel, bound to the real bridge and following the open PR.
import { pullRequests } from "../pr/session.ts";
import { useStore, useStoreValue } from "../store.ts";
import { createDiffModel } from "./diffModel.ts";
import { fileUrl } from "./rows.ts";

export const diffPanel = createDiffModel(window.okaybox.pullRequest);

pullRequests.store.subscribe(() => diffPanel.follow(pullRequests.store.get().pr));

export const useDiffPanel = () => useStore(diffPanel.store);

export const useDiffOpen = () => useStoreValue(diffPanel.store, (view) => view.open);

/** The file the diff is on. */
export const useDiffPath = () => useStoreValue(diffPanel.store, (view) => view.path);

/** Fetches the PR again, taking in new commits, and its diff if that failed. */
export async function reloadPullRequest(): Promise<void> {
  await pullRequests.reload();
  diffPanel.retry();
}

/** Opens a file's diff on GitHub, for the files okaybox can't show. */
export async function openFileOnGitHub(path: string): Promise<void> {
  const { pr } = pullRequests.store.get();
  if (pr) window.open(await fileUrl(pr.url, path), "_blank");
}
