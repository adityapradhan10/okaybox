/**
 * GitHub adapter. Runs in the main process only.
 * See docs/internals/04_github.md.
 */
export {
  checkPullRequest,
  fetchViewer,
  isPullRequestRef,
  type PullRequestCheckResult,
  type Viewer,
  type ViewerResult,
} from "./api.ts";
export { fetchCommitMessages, type CommitMessages } from "./commits.ts";
export { fetchDiff } from "./diff.ts";
export { fetchTimeline } from "./history.ts";
export { isGitHubLogin, listGhLogins, readGhToken, type GhLogins, type RunCommand } from "./gh.ts";
export {
  pollForToken,
  requestDeviceCode,
  type DeviceCode,
  type DeviceCodeResult,
  type PollResult,
} from "./deviceFlow.ts";
export { type GithubFailure, type GraphqlResult } from "./graphql.ts";
export { fetchInbox, type InboxFetch, type InboxViewer, type RateBudget } from "./inbox.ts";
export { orgFixUrl, type Blocked, type OrgAccessEntry } from "./orgs.ts";
export { fetchViewerOrgs, type ViewerOrgs } from "./viewerOrgs.ts";
export {
  fetchOwnReviews,
  postReview,
  type OwnReview,
  type ReviewComment,
  type ReviewRequest,
} from "./postReview.ts";
export { fetchPullRequest } from "./pullRequest.ts";
export { setFileViewed, type ViewedChange } from "./viewed.ts";
