// Wires the pull request service to GitHub and the PR and diff caches under userData.
import {
  checkPullRequest,
  fetchCommitMessages,
  fetchDiff,
  fetchPullRequest,
  fetchTimeline,
  setFileViewed,
} from "@okaybox/source-control-github";
import { app } from "electron";
import path from "node:path";

import type { AuthService } from "../auth/authService.ts";
import type { WriteQueue } from "../data/writeQueue.ts";
import { diffCache } from "./diffCache.ts";
import type { PullRequestCache } from "./prCache.ts";
import { createPullRequestService, type PullRequestService } from "./pullRequestService.ts";

export function createAppPullRequest(
  auth: AuthService,
  inOrder: WriteQueue,
  prs: PullRequestCache,
): PullRequestService {
  return createPullRequestService({
    auth,
    fetchPullRequest: (token, ref) => fetchPullRequest(token, ref),
    checkPullRequest: (token, request) => checkPullRequest(token, request),
    fetchDiff: (token, ref) => fetchDiff(token, ref),
    fetchTimeline: (token, ref) => fetchTimeline(token, ref),
    setFileViewed: (token, change) => setFileViewed(token, change),
    fetchCommitMessages: (token, request) => fetchCommitMessages(token, request),
    diffs: diffCache(path.join(app.getPath("userData"), "cached", "diffs"), inOrder),
    prs,
  });
}
