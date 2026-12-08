// Wires reviewer runs and drafts to the registered reviewers, the PR and checkout services, the
// files under userData and the renderer. Adding a reviewer means adding its adapter here.
import { EventChannel, type PullRequestRef } from "@okaybox/contracts";
import { createClaudeReviewer } from "@okaybox/reviewer-claude";
import { createCodexReviewer } from "@okaybox/reviewer-codex";
import { fetchOwnReviews, postReview } from "@okaybox/source-control-github";
import { app } from "electron";
import { randomUUID } from "node:crypto";

import type { AuthService } from "../auth/authService.ts";
import type { CheckoutService } from "../checkouts/checkouts.ts";
import type { WriteQueue } from "../data/writeQueue.ts";
import type { PullRequestService } from "../pullRequest/pullRequestService.ts";
import { createReviewerSwitches } from "../settings/reviewerSwitches.ts";
import type { SettingsStore } from "../settings/settingsFile.ts";
import { broadcast } from "../window/broadcast.ts";
import { draftFiles } from "./draftFiles.ts";
import { createDraftService, type DraftService } from "./draftService.ts";
import { createPostService, type PostService } from "./postService.ts";
import { createReviewerStatus, type ReviewerStatusService } from "./reviewerStatus.ts";
import { createReviewService, type ReviewService } from "./reviewService.ts";

const emit = (ref: PullRequestRef) => broadcast(EventChannel.draftsChanged, ref);

export function createAppReviews(deps: {
  auth: AuthService;
  inOrder: WriteQueue;
  pullRequest: PullRequestService;
  checkouts: CheckoutService;
  settings: SettingsStore;
}): {
  reviews: ReviewService;
  drafts: DraftService;
  reviewers: ReviewerStatusService;
  posting: PostService;
} {
  const drafts = createDraftService({
    files: (login) => draftFiles(app.getPath("userData"), login),
    login: () => deps.auth.login(),
    inOrder: deps.inOrder,
    pullRequest: deps.pullRequest,
    now: Date.now,
    newId: randomUUID,
    emit,
  });
  const adapters = [createClaudeReviewer(), createCodexReviewer()];
  const reviewers = createReviewerStatus({
    adapters,
    drafts,
    switches: createReviewerSwitches({
      settings: deps.settings,
      inOrder: deps.inOrder,
      login: () => deps.auth.login(),
    }),
  });
  const reviews = createReviewService({
    adapters,
    pullRequest: deps.pullRequest,
    checkouts: deps.checkouts,
    drafts,
    turnedOn: () => reviewers.turnedOn(),
    emit: (run) => broadcast(EventChannel.reviewProgress, run),
    now: Date.now,
    newId: randomUUID,
  });
  const posting = createPostService({
    auth: deps.auth,
    drafts,
    pullRequest: deps.pullRequest,
    postReview: (token, request) => postReview(token, request),
    fetchOwnReviews: (token, request) => fetchOwnReviews(token, request),
    now: Date.now,
    emit,
  });
  return { reviews, drafts, reviewers, posting };
}
