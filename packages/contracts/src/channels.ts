// IPC channel names: okaybox:<area>:<verb>. Invoke channels are request/response;
// event channels are pushed from main. See docs/internals/02_ipc-contracts.md.

export const InvokeChannel = {
  authGetState: "okaybox:auth:get-state",
  authStartDeviceFlow: "okaybox:auth:start-device-flow",
  authUseGhCli: "okaybox:auth:use-gh-cli",
  authSignOut: "okaybox:auth:sign-out",

  inboxGet: "okaybox:inbox:get",
  inboxRefresh: "okaybox:inbox:refresh",
  inboxSetOrgHidden: "okaybox:inbox:set-org-hidden",
  inboxSetLayout: "okaybox:inbox:set-layout",

  keyBindingsGet: "okaybox:key-bindings:get",
  keyBindingsSet: "okaybox:key-bindings:set",

  localDataClear: "okaybox:local-data:clear",

  appearanceGetTheme: "okaybox:appearance:get-theme",
  appearanceSetTheme: "okaybox:appearance:set-theme",

  pullRequestGet: "okaybox:pull-request:get",
  pullRequestRefresh: "okaybox:pull-request:refresh",
  pullRequestCheck: "okaybox:pull-request:check",
  pullRequestDiff: "okaybox:pull-request:diff",
  pullRequestSetViewed: "okaybox:pull-request:set-viewed",
  pullRequestTimeline: "okaybox:pull-request:timeline",

  reviewersStatus: "okaybox:reviewers:status",
  reviewersSetEnabled: "okaybox:reviewers:set-enabled",
  reviewersList: "okaybox:reviewers:list",
  reviewersRun: "okaybox:reviewers:run",
  reviewersStop: "okaybox:reviewers:stop",
  reviewersStopAll: "okaybox:reviewers:stop-all",
  reviewersRuns: "okaybox:reviewers:runs",
  reviewersGists: "okaybox:reviewers:gists",

  draftsList: "okaybox:drafts:list",
  draftsUpdate: "okaybox:drafts:update",
  draftsComment: "okaybox:drafts:comment",
  draftsPost: "okaybox:drafts:post",
  draftsMarkPosted: "okaybox:drafts:mark-posted",
} as const;

export type InvokeChannel = (typeof InvokeChannel)[keyof typeof InvokeChannel];

export const EventChannel = {
  authChanged: "okaybox:auth:changed",
  inboxChanged: "okaybox:inbox:changed",
  reviewProgress: "okaybox:reviewers:progress",
  draftsChanged: "okaybox:drafts:changed",
} as const;

export type EventChannel = (typeof EventChannel)[keyof typeof EventChannel];
