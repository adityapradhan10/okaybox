// Runs reviewers on a PR. A run copies the PR's head into a read-only checkout, runs each chosen
// reviewer there in parallel, and adds its findings to the PR's drafts as it finishes. Runs belong
// to main, not the screen: leaving the PR doesn't stop them. Reads only adapter ids and labels,
// never a reviewer's name. See docs/internals/03_reviewers.md.
import type {
  DesktopBridge,
  PullRequest,
  PullRequestDiff,
  PullRequestRef,
  Result,
  ReviewCoverage,
  ReviewerId,
  ReviewFailure,
  ReviewRun,
} from "@okaybox/contracts";
import {
  buildReviewPrompt,
  cleanFindings,
  reviewCoverage,
  type ReviewerAdapter,
  type RunResult,
} from "@okaybox/reviewer-core";

import type { CheckoutService } from "../checkouts/checkouts.ts";
import { signedOut } from "../github/failure.ts";
import type { PullRequestService } from "../pullRequest/pullRequestService.ts";
import type { DraftService, DraftSession } from "./draftService.ts";
import { infoOf } from "./reviewerStatus.ts";

export interface ReviewDeps {
  adapters: readonly ReviewerAdapter[];
  pullRequest: Pick<PullRequestService, "get" | "diff" | "commitMessages">;
  checkouts: Pick<CheckoutService, "prepare">;
  drafts: Pick<DraftService, "add" | "session">;
  /** The adapters the viewer hasn't turned off. */
  turnedOn(): Promise<readonly ReviewerAdapter[]>;
  /** Tells the renderer a run started, made progress or ended. */
  emit(run: ReviewRun): void;
  now(): number;
  newId(): string;
}

export type ReviewService = Omit<
  DesktopBridge["reviewers"],
  "onProgress" | "status" | "setEnabled" | "gists"
> & {
  /** For "Clear local data" and quitting: stops every run and forgets them. */
  forget(): void;
  /** Call when sign-in changes: forgets the runs if another account, or none, is signed in now. */
  followViewer(): void;
};

/** What every run of one start shares: the PR, its diff and the prompt. */
interface Job {
  pr: PullRequest;
  diff: PullRequestDiff;
  prompt: string;
  coverage: ReviewCoverage;
  /** Whose drafts the findings go to. A run from before "Clear local data" saves nothing. */
  session: DraftSession;
}

interface Live {
  run: ReviewRun;
  stop: AbortController;
  /** The account that started it. */
  login: string;
}

const OK = { ok: true, value: undefined } as const;

const invalid = (message: string): Result<never> => ({
  ok: false,
  error: { code: "invalid_input", message },
});

const RELOADED = invalid("The PR was reloading. Try again.");
const SIGNED_OUT = signedOut("Sign in to run reviewers.");
const CHANGED = signedOut("You signed out meanwhile.");

const keyOf = (ref: PullRequestRef) => `${ref.owner}/${ref.repo}#${ref.number}`.toLowerCase();

/** Why the checkout failed, as the run's failure; null when it was stopped. */
function checkoutFailure(reason: string, message: string): ReviewFailure | null {
  if (reason === "stopped") return null;
  const kinds: Partial<Record<string, ReviewFailure["kind"]>> = {
    "no-git": "no_git",
    moved: "new_commits",
  };
  return { kind: kinds[reason] ?? "no_copy", message };
}

/** The adapter's failure as the run's; null when it was stopped. */
function runFailure(result: Extract<RunResult, { ok: false }>): ReviewFailure | null {
  const { kind, message, output } = result.error;
  if (kind === "stopped") return null;
  return output === undefined ? { kind, message } : { kind, message, output };
}

export function createReviewService(deps: ReviewDeps): ReviewService {
  /** The latest run of each reviewer, per PR. */
  const latest = new Map<string, Map<ReviewerId, Live>>();
  const byId = new Map<string, Live>();

  const adapterOf = (id: ReviewerId) => deps.adapters.find((adapter) => adapter.id === id);

  const update = (live: Live, change: Partial<ReviewRun>) => {
    live.run = { ...live.run, ...change };
    if (byId.get(live.run.id) === live) deps.emit(live.run);
  };

  const end = (live: Live, change: Partial<ReviewRun>) => {
    const run: ReviewRun = { ...live.run, ...change, finishedAt: deps.now() };
    delete run.activity;
    live.run = run;
    if (byId.get(run.id) === live) deps.emit(run);
  };

  /** Fails, stops or finishes `live` from the reviewer's result. */
  async function finish(live: Live, job: Job, result: RunResult) {
    if (!result.ok) {
      const failure = runFailure(result);
      end(live, failure ? { status: "failed", failure } : { status: "stopped" });
      return;
    }
    const { kept, dropped } = cleanFindings(result.value.findings, job.diff.files);
    const { run } = live;
    const counts = await deps.drafts.add(
      {
        run: { id: run.id, ref: run.ref, headSha: run.headSha },
        reviewer: run.reviewer,
        label: run.label,
        findings: kept,
        files: job.diff.files,
        threads: job.pr.threads,
        gist: result.value.gist
          ? { points: result.value.gist, diagram: result.value.diagram ?? null }
          : null,
      },
      job.session,
    );
    if (counts === null) return;
    const summary = { ...counts, outsideDiff: dropped.length, text: result.value.summary };
    end(live, { status: "done", summary });
  }

  async function execute(live: Live, adapter: ReviewerAdapter, job: Job) {
    const signal = live.stop.signal;
    const { pr } = job;
    const copy = await deps.checkouts.prepare(
      { ref: pr.ref, baseRef: pr.baseRef, headSha: pr.headSha },
      signal,
    );
    if (!copy.ok) {
      const failure = checkoutFailure(copy.reason, copy.message);
      end(live, failure ? { status: "failed", failure } : { status: "stopped" });
      return;
    }
    try {
      update(live, { activity: "Starting" });
      const result = await adapter.run(
        { prompt: job.prompt, checkout: copy.checkout.dir },
        signal,
        (activity) => update(live, { activity }),
      );
      await finish(live, job, result);
    } finally {
      copy.checkout.release();
    }
  }

  /** Starts `adapter` on the job, or returns its run already going on the PR. */
  function start(adapter: ReviewerAdapter, job: Job): ReviewRun {
    const key = keyOf(job.pr.ref);
    const runs = latest.get(key) ?? new Map<ReviewerId, Live>();
    latest.set(key, runs);
    const current = runs.get(adapter.id);
    if (current?.run.status === "running") return current.run;
    if (current) byId.delete(current.run.id);
    const live: Live = {
      stop: new AbortController(),
      login: job.session.login,
      run: {
        id: deps.newId(),
        ref: job.pr.ref,
        reviewer: adapter.id,
        label: adapter.label,
        headSha: job.pr.headSha,
        status: "running",
        startedAt: deps.now(),
        activity: "Copying the PR",
        coverage: job.coverage,
      },
    };
    runs.set(adapter.id, live);
    byId.set(live.run.id, live);
    deps.emit(live.run);
    execute(live, adapter, job).catch((error: unknown) => {
      const message = `Couldn't save the drafts: ${error instanceof Error ? error.message : String(error)}`;
      end(live, { status: "failed", failure: { kind: "not_saved", message } });
    });
    return live.run;
  }

  /** The PR as the viewer sees it, and the diff of exactly that head. */
  async function load(
    ref: PullRequestRef,
  ): Promise<Result<{ pr: PullRequest; diff: PullRequestDiff }>> {
    const pr = await deps.pullRequest.get(ref);
    if (!pr.ok) return pr;
    const diff = await deps.pullRequest.diff(ref);
    if (!diff.ok) return diff;
    // A reload between the two calls: line numbers would be on another commit.
    if (diff.value.headSha !== pr.value.headSha) return RELOADED;
    return { ok: true, value: { pr: pr.value, diff: diff.value } };
  }

  const stopRuns = (lives: Iterable<Live>) => {
    for (const live of lives) live.stop.abort();
  };

  const forget = () => {
    stopRuns(byId.values());
    byId.clear();
    latest.clear();
  };

  return {
    async list(ref) {
      const [reviewers, loaded] = await Promise.all([
        deps.turnedOn().then((adapters) => Promise.all(adapters.map(infoOf))),
        load(ref),
      ]);
      const coverage = loaded.ok ? reviewCoverage(loaded.value.diff.files) : null;
      return { ok: true, value: { reviewers, coverage } };
    },

    async run(ref, reviewers) {
      const chosen = [...new Set(reviewers)].map(adapterOf);
      if (chosen.length === 0) return invalid("Choose at least one reviewer.");
      if (chosen.some((adapter) => adapter === undefined)) return invalid("Unknown reviewer.");
      const on = await deps.turnedOn();
      if (chosen.some((adapter) => adapter && !on.includes(adapter))) {
        return invalid("That reviewer is turned off. Turn it on in Settings → Reviewers.");
      }
      const session = deps.drafts.session();
      if (!session) return SIGNED_OUT;
      const loaded = await load(ref);
      if (!loaded.ok) return loaded;
      const { pr, diff } = loaded.value;
      // Fetched here, not when the PR opens, so opening a PR stays one query.
      const commits = await deps.pullRequest.commitMessages(ref, pr.headSha);
      if (!commits.ok) return commits;
      const now = deps.drafts.session();
      if (now?.login !== session.login || now.cleared !== session.cleared) return CHANGED;
      const { messages, omitted } = commits.value;
      const context = { ...pr, commits: messages, earlierCommits: omitted };
      const { prompt, coverage } = buildReviewPrompt(context, diff.files);
      const job: Job = { pr, diff, prompt, coverage, session };
      const runs = chosen.flatMap((adapter) => (adapter ? [start(adapter, job)] : []));
      return { ok: true, value: runs };
    },

    async stop(runId) {
      const live = byId.get(runId);
      if (!live) return invalid("No such run.");
      live.stop.abort();
      return OK;
    },

    async stopAll(ref) {
      stopRuns(latest.get(keyOf(ref))?.values() ?? []);
      return OK;
    },

    async runs(ref) {
      const runs = [...(latest.get(keyOf(ref))?.values() ?? [])].map((live) => live.run);
      return { ok: true, value: runs };
    },

    forget,

    followViewer() {
      const login = deps.drafts.session()?.login;
      if ([...byId.values()].some((live) => live.login !== login)) forget();
    },
  };
}
