// The app's one pull request model and its timeline, bound to the real bridge.
import { useStore } from "../store.ts";
import { createPullRequestModel } from "./prModel.ts";
import { createTimelineModel } from "./timelineModel.ts";

export const pullRequests = createPullRequestModel(window.okaybox.pullRequest);

export const usePullRequestView = () => useStore(pullRequests.store);

/** The open PR's history, for the Timeline tab. */
export const timelines = createTimelineModel(window.okaybox.pullRequest);
