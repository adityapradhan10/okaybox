# The problem

Coding agents now write most of the code in a pull request. Reading that code line by line is no
longer the hard part of a review. Reviewers need to answer different questions:

1. **What was this change meant to do?**
2. **Does it actually do that, and nothing more?**
3. **What did the agent assume or decide along the way?**
4. **What could it break, and what shows it works?**

## Where the answers live today

| Question            | Where it is today                                                                   |
| ------------------- | ----------------------------------------------------------------------------------- |
| Intent              | The linked issue, the PR title, sometimes the first paragraph of the body           |
| Match / scope creep | Nowhere. The reviewer compares the issue and the diff in their head                 |
| Decisions           | The agent's session (not visible), a long generated PR description, commit messages |
| Risk                | The reviewer's own knowledge of the codebase                                        |
| Evidence            | CI checks, test changes in the diff, earlier review comments                        |

GitHub's PR page is built around the diff. Every other answer is a click, a tab or a scroll away,
so reviewers rebuild the context in their heads, one PR at a time.

## What happens as a result

Agents open more PRs than people can read. Reviewers then do one of two things:

- **Skim and approve.** Fast, but the review no longer catches what it should.
- **Become the bottleneck.** Careful, but the queue grows faster than it drains.

Neither is a tooling problem you can fix with a better diff alone. The diff answers "what changed",
and reviewers now need "should this have changed, and how do I know it works".

## What okaybox does about it

okaybox is one local inbox for every review waiting on you. v0.1 starts with the core review loop:
an inbox across all your repos, a diff that is faster and clearer than GitHub's, and Claude Code and
Codex as reviewers whose findings arrive as draft comments you approve before anything is posted.
See the [PRD](./01_prd.md).

After v0.1, okaybox puts intent, match, decisions, risk and evidence first, so the reviewer can
decide quickly and open the diff only where it's needed. See [the PR brief](./03_pr-brief.md).

It doesn't ship its own AI. It organizes the review work and runs the agents the reviewer already
uses on their own subscriptions. That keeps it free, keeps code on the user's machine, and avoids a
second AI bill.

## Non-goals

From the [PRD](./01_prd.md#non-goals):

- **Building or hosting a model.**
- **A hosted SaaS or paid tier.** No okaybox server, account or team dashboard.
- **Replacing GitHub as the place where reviews are stored.** Comments, approvals and merges live
  on GitHub. okaybox keeps only local drafts and caches.

And for now:

- **Windows.** macOS and Linux only.
