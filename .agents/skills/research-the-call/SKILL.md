---
name: research-the-call
description: Research a product or technical decision online and come back with one recommendation, its costs, and sources, then record it once the user agrees. Use when the user asks "which is best", "research this", "what should we use", or when work reaches a choice between approaches (auth method, library, platform API, hosting, data model) that the code and docs don't already settle. Not for looking up a single fact or for decisions already recorded in the PRD.
---

# Research the call

Turn an open question into a decision the user can agree to in one read: what to do, why, what it
costs, and what would make us revisit it. Research first, recommend once, record after approval.

This skill only researches and proposes. Don't implement the choice, register apps, install
dependencies, or edit docs to reflect it until the user agrees.

## 1. Frame the decision

Before searching, write down for yourself:

- **The question** in one line, e.g. "How should users sign in to GitHub?"
- **The requirement that decides it.** Find the product requirement the choice must serve, from
  [the PRD](../../../docs/product/01_prd.md) and the [principles](../../../docs/product/02_principles.md).
  e.g. "an inbox of review requests across all your repos".
- **Constraints** the principles impose, e.g. local and private, no account, speed.
- **The options**, including the obvious default, the vendor's recommended approach, and what
  established projects do. Aim for three to five.

If the decision is already recorded in the [PRD decisions](../../../docs/product/01_prd.md#decisions),
say so and stop, unless the user is asking to revisit it.

## 2. See how established projects solve it

Find two or three mature open-source projects that faced the same problem, and read their source
with `gh api repos/<owner>/<repo>/...`, not just their docs or README. Comments and fallbacks in the
code often reveal the trade-off they hit. Note each one's choice and why it does or doesn't fit
okaybox's requirement. Don't copy a choice by default: their products differ.

Projects studied this way are research input only. Don't name them in anything committed to the
repo (docs, code comments, commit messages, PR descriptions); describe the approach on its own
merits instead. Naming them in the chat reply to the user is fine. See
[Private names](../../../AGENTS.md#private-names).

## 3. Research

- **Search in parallel.** Send several searches in one turn, one per option or open question. Use
  standard mode first; use extended only when results are thin, outdated or contradictory.
- **Primary sources win.** Vendor docs, specs (RFCs), official changelogs and source code. Use
  community threads, blog posts and third-party libraries as leads, and label them as such.
- **Verify load-bearing claims.** Any fact the recommendation depends on must come from a primary
  source. If a search summary can't quote it, search again with that source's domain
  (`allowed_domains`) or read the page.
- **Check recency.** Note dates. Prefer the current docs over versioned or enterprise copies, and look
  for changelog entries that changed the answer.
- **Look for the disqualifier.** The most useful fact is usually the one that rules an option out
  against the deciding requirement, e.g. "a GitHub App's user token only reaches repos where the app
  is installed". Search for limits, restrictions and known problems, not only features.

Stop when every option has a verified answer on the deciding requirement and its main cost. More
sources after that rarely change the call.

## 4. Recommend

Reply in this shape. Keep it short enough to read in a minute.

1. **The recommendation** in one or two sentences, bold, first.
2. **A comparison table**: one row per option, columns for the deciding requirement and two or
   three other criteria that matter. Mark the disqualifier plainly.
3. **Why not the others**, one short bullet each, starting with the vendor's recommended option if
   you're not choosing it.
4. **What it costs**: the honest downsides of the recommendation and how we'll handle them.
5. **What the user needs to do**, if anything (register an app, approve a cost).
6. **When to revisit**: the change that would flip the call.
7. **Sources**: a markdown link for every source used, primary ones first.

Say which claims rest on community reports only. Don't present a guess as a finding.

## 5. Record, once the user agrees

1. Add a row to the **Decisions** table at the end of the [PRD](../../../docs/product/01_prd.md#decisions),
   newest first: date, the decision in bold plus one sentence, and the deciding reason with a link to
   the detailed doc.
2. Write the detail in the doc that owns the area (usually under `docs/internals/`): the choice, why
   not the alternatives, the costs, and when to revisit.
3. Update every doc, roadmap item, PRD line and code comment the decision makes wrong. Search the
   repo for the old wording.
4. Run `pnpm fmt` and check that doc links still resolve.
