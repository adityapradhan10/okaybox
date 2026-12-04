// Registers a handler for every invoke channel in @okaybox/contracts. Channels
// whose feature hasn't landed resolve to `not_implemented`, so the renderer can
// be built against the real bridge. Replace them one by one, following the week
// plan in docs/product/01_prd.md.
import { InvokeChannel, type PullRequestRef, type Result } from "@okaybox/contracts";
import { isGitHubLogin, isPullRequestRef } from "@okaybox/source-control-github";
import { ipcMain } from "electron";

import type { AuthService } from "../auth/authService.ts";
import type { InboxService } from "../inbox/inboxService.ts";
import type { PullRequestService } from "../pullRequest/pullRequestService.ts";
import type { DraftService } from "../reviews/draftService.ts";
import {
  isDraftChange,
  isId,
  isNewComment,
  isPostReview,
  isReviewerIds,
} from "../reviews/input.ts";
import type { PostService } from "../reviews/postService.ts";
import type { ReviewerStatusService } from "../reviews/reviewerStatus.ts";
import type { ReviewService } from "../reviews/reviewService.ts";
import type { AppearanceService } from "../settings/appearance.ts";
import type { KeyBindingsService } from "../settings/keyBindings.ts";
import { isKeyBindings, isLayoutChange, isTheme } from "../settings/settingsFile.ts";

export interface Services {
  auth: AuthService;
  inbox: InboxService;
  pullRequest: PullRequestService;
  keyBindings: KeyBindingsService;
  appearance: AppearanceService;
  reviews: ReviewService;
  reviewers: ReviewerStatusService;
  drafts: DraftService;
  posting: PostService;
  clearLocalData(): Promise<void>;
}

const notImplemented = (channel: string): Result<never> => ({
  ok: false,
  error: { code: "not_implemented", message: `${channel} is not implemented yet` },
});

const invalidInput = (message: string): Result<never> => ({
  ok: false,
  error: { code: "invalid_input", message },
});

/** Catches anything a handler throws: calls never reject across IPC. */
const safely = async <T>(work: () => Promise<Result<T>>): Promise<Result<T>> => {
  try {
    return await work();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: { code: "internal", message } };
  }
};

/** Runs `work` on a pull request ref from the renderer, once it's checked. */
const withRef =
  <T>(work: (ref: PullRequestRef) => Promise<Result<T>>) =>
  (ref: unknown): Promise<Result<T>> =>
    isPullRequestRef(ref)
      ? safely(() => work(ref))
      : Promise.resolve(invalidInput("Expected a pull request: owner, repo and number."));

export function registerIpcHandlers(services: Services): void {
  const { auth, inbox, pullRequest, keyBindings, appearance, reviews, reviewers, drafts } =
    services;
  const handlers: Partial<Record<InvokeChannel, (...args: unknown[]) => Promise<Result<unknown>>>> =
    {
      [InvokeChannel.authGetState]: () => safely(() => auth.getState()),
      [InvokeChannel.authUseGhCli]: (login) =>
        isGitHubLogin(login)
          ? safely(() => auth.useGhCli(login))
          : Promise.resolve(invalidInput("Expected a GitHub login.")),
      [InvokeChannel.authStartDeviceFlow]: () => safely(() => auth.startDeviceFlow()),
      [InvokeChannel.authSignOut]: () => safely(() => auth.signOut()),
      [InvokeChannel.inboxGet]: () => safely(() => inbox.get()),
      [InvokeChannel.inboxRefresh]: () => safely(() => inbox.refresh()),
      [InvokeChannel.inboxSetOrgHidden]: (org, hidden) =>
        isGitHubLogin(org) && typeof hidden === "boolean"
          ? safely(() => inbox.setOrgHidden(org, hidden))
          : Promise.resolve(invalidInput("Expected an org login and true or false.")),
      [InvokeChannel.inboxSetLayout]: (change) =>
        isLayoutChange(change)
          ? safely(() => inbox.setLayout(change))
          : Promise.resolve(invalidInput("Expected showOwn, collapsed or only.")),
      [InvokeChannel.keyBindingsGet]: () => safely(() => keyBindings.get()),
      [InvokeChannel.keyBindingsSet]: (keys) =>
        isKeyBindings(keys)
          ? safely(() => keyBindings.set(keys))
          : Promise.resolve(invalidInput("Expected key bindings by action id.")),
      [InvokeChannel.appearanceGetTheme]: () => safely(() => appearance.getTheme()),
      [InvokeChannel.appearanceSetTheme]: (theme) =>
        isTheme(theme)
          ? safely(() => appearance.setTheme(theme))
          : Promise.resolve(invalidInput("Expected system, light or dark.")),
      [InvokeChannel.localDataClear]: () =>
        safely(async () => {
          await services.clearLocalData();
          return { ok: true, value: undefined };
        }),
      [InvokeChannel.pullRequestGet]: withRef((ref) => pullRequest.get(ref)),
      [InvokeChannel.pullRequestRefresh]: withRef((ref) => pullRequest.refresh(ref)),
      [InvokeChannel.pullRequestCheck]: withRef((ref) => pullRequest.check(ref)),
      [InvokeChannel.pullRequestDiff]: withRef((ref) => pullRequest.diff(ref)),
      [InvokeChannel.pullRequestTimeline]: withRef((ref) => pullRequest.timeline(ref)),
      [InvokeChannel.pullRequestSetViewed]: (ref, path, viewed) =>
        typeof path === "string" && typeof viewed === "boolean"
          ? withRef((checked) => pullRequest.setViewed(checked, path, viewed))(ref)
          : Promise.resolve(invalidInput("Expected a file path and true or false.")),
      [InvokeChannel.reviewersStatus]: () => safely(() => reviewers.status()),
      [InvokeChannel.reviewersSetEnabled]: (id, enabled) =>
        isId(id) && typeof enabled === "boolean"
          ? safely(() => reviewers.setEnabled(id, enabled))
          : Promise.resolve(invalidInput("Expected a reviewer id and true or false.")),
      [InvokeChannel.reviewersList]: withRef((ref) => reviews.list(ref)),
      [InvokeChannel.reviewersRun]: (ref, ids) =>
        isReviewerIds(ids)
          ? withRef((checked) => reviews.run(checked, ids))(ref)
          : Promise.resolve(invalidInput("Expected a list of reviewer ids.")),
      [InvokeChannel.reviewersStop]: (runId) =>
        isId(runId)
          ? safely(() => reviews.stop(runId))
          : Promise.resolve(invalidInput("Expected a run id.")),
      [InvokeChannel.reviewersStopAll]: withRef((ref) => reviews.stopAll(ref)),
      [InvokeChannel.reviewersRuns]: withRef((ref) => reviews.runs(ref)),
      [InvokeChannel.reviewersGists]: withRef((ref) => drafts.gists(ref)),
      [InvokeChannel.draftsList]: withRef((ref) => drafts.list(ref)),
      [InvokeChannel.draftsUpdate]: (ref, id, change) =>
        isId(id) && isDraftChange(change)
          ? withRef((checked) => drafts.update(checked, id, change))(ref)
          : Promise.resolve(invalidInput("Expected a draft id and one change to it.")),
      [InvokeChannel.draftsComment]: (ref, comment) =>
        isNewComment(comment)
          ? withRef((checked) => drafts.comment(checked, comment))(ref)
          : Promise.resolve(invalidInput("Expected a comment on lines of a file.")),
      [InvokeChannel.draftsPost]: (input) =>
        isPostReview(input)
          ? withRef((ref) => services.posting.post({ ...input, ref }))(
              (input as { ref?: unknown }).ref,
            )
          : Promise.resolve(invalidInput("Expected a review: event, summary, commit and drafts.")),
      [InvokeChannel.draftsMarkPosted]: withRef((ref) => services.posting.markPosted(ref)),
    };

  for (const channel of Object.values(InvokeChannel)) {
    const handler = handlers[channel];
    ipcMain.handle(channel, (_event, ...args: unknown[]) =>
      handler ? handler(...args) : notImplemented(channel),
    );
  }
}
