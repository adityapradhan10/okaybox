---
name: wayfinder
description: Plan a huge chunk of work (more than one agent session can hold) as a shared map of decision tickets on GitHub Issues, and resolve them one at a time until the way to the destination is clear.
disable-model-invocation: true
---

# Wayfinder

A loose idea has arrived, too big for one agent session, and wrapped in fog: the way from here to the **destination** isn't visible yet. Wayfinding is about finding that way, not charging at the destination. This skill charts the way as a **shared map** on the repo's issue tracker, then works its **decision tickets** (questions whose resolution is a decision, not slices of a build to execute) one at a time until the route is clear.

The destination varies per effort, and naming it is the first act of charting: it shapes every ticket. It might be a spec to hand off and iterate on, a decision to lock before planning starts, or a change made in place like a data-structure migration. The map is domain-agnostic: engineering work, docs, whatever fits the shape.

Use it only when the effort needs more than one session. If one conversation can hold the whole thing, interview the user directly instead.

## Plan, don't do

Wayfinder is **planning** by default: each ticket resolves a decision, and the map is done when the way is clear, with nothing left to decide before someone goes and does the thing. The pull to just do the work is usually the signal you've reached the edge of the map and it's time to hand off. An effort can override this in its **Notes**, but only when the user says so in the conversation; never write that override yourself. Absent it, produce decisions, not deliverables, and treat any `wayfinder:task` ticket that looks like a slice of the build as mis-typed.

## Refer by name

Every map and ticket is an issue, so it has a **name**: its title. In everything the human reads (narration, the map's Decisions-so-far), refer to it by that name, never by a bare id, number, or slug. A wall of `#42, #43, #44` is illegible; names read at a glance. The id and URL don't vanish; a name wraps its link, but they ride _inside_ the name, never stand in for it.

## The Map

The map is a single issue on this repo's GitHub Issues, labelled `wayfinder:map`, the canonical artifact. Its tickets are sub-issues of the map.

The map is an **index**, not a store. It lists the decisions made and points at the tickets that hold their detail; a decision lives in exactly one place, its ticket, so the map never restates it, only gists it and links.

**How the map, its sub-issues, blocking, and frontier queries are expressed lives in [the issue tracker doc](../../../docs/operations/02_issue-tracker.md#wayfinding-operations).** Follow it for every tracker operation.

### The map body

The whole map at low resolution, loaded once per session. Open tickets are **not** listed: they are open sub-issues, found by query.

```markdown
## Destination

<what reaching the end of this map looks like: the spec, decision, or change this effort is finding its way to. One or two lines; every session orients to it before choosing a ticket.>

## Notes

<domain; skills and docs every session should consult; standing preferences for this effort>

## Decisions so far

<!-- the index: one line per closed ticket, enough to judge relevance, then zoom the link for the detail the ticket holds -->

- [<closed ticket title>](link): <one-line gist of the answer>

## Not yet specified

<!-- see "Fog of war": in-scope fog you can't ticket yet; graduates as the frontier advances -->

## Out of scope

<!-- see "Out of scope": work ruled beyond the destination; closed, never graduates -->
```

### Tickets

Each ticket is a **sub-issue** of the map; the issue number is its identity. Its body is the question, sized to one agent session:

```markdown
## Question

<the decision or investigation this ticket resolves>
```

Each ticket carries a `wayfinder:<type>` label, one of `research`, `prototype`, `grilling`, `task` (see [Ticket types](#ticket-types)). `wayfinder:` labels are the only labels a map and its tickets carry: they are decisions, not implementation work.

A session **claims** a ticket by assigning it to the user driving the map, **first**, before any work, so concurrent sessions skip it. That assignee _is_ the claim: an open, unassigned ticket is unclaimed.

Blocking uses GitHub's **native** issue dependencies, because they render the frontier in GitHub's own UI, so the human sees what's takeable without opening the map. A ticket is **unblocked** when every ticket blocking it is closed; the **frontier** is the open, unblocked, unclaimed sub-issues, the edge of the known.

The answer isn't part of the body; it's recorded on resolution (see [Work through the map](#work-through-the-map)). Assets created while resolving a ticket are linked from the issue, not pasted in.

## Ticket types

Every ticket is either **HITL** (human in the loop, worked _with_ a human who speaks for themselves) or **AFK**, driven by the agent alone. A HITL ticket only resolves through that live exchange; the agent never stands in for the human's side of it. An agent that answers its own questions, or picks between prototypes itself, has broken it.

- **Research** (AFK): reading documentation, third-party APIs, or source code to surface a fact a decision waits on. Resolved by a subagent with a fresh context that follows steps 1 to 4 of the `research-the-call` skill and stops there: it reports findings and a recommendation on the ticket, and records nothing in the PRD. Use when knowledge outside the working directory is required.
- **Prototype** (HITL): raise the fidelity of the discussion by making a cheap, rough, concrete artifact to react to (an outline, a stub, a throwaway UI or logic sketch). Build it in the scratch directory or on the ticket's throwaway branch, never on `main` or a feature branch, and link it from the ticket. The user chooses; the agent doesn't. Use when "how should it look" or "how should it behave" is the key question.
- **Grilling** (HITL): conversation, the default case. Interview the user one question at a time, each with your recommended answer and the reason in a sentence or two, so they can agree in a word. Keep questions short. Check answers against the glossary ([docs/internals/00_glossary.md](../../../docs/internals/00_glossary.md)) and the PRD, and flag any term the answer uses differently from them.
- **Task** (HITL or AFK): manual work that must happen before a _decision_ can be made: nothing to decide, prototype, or research, but the discussion is blocked until it's done. Provisioning access, moving data so its shape can be seen. This is the one type that _does_ rather than decides, and it earns its place by unblocking a decision, not by delivering the destination. The agent drives it alone where [AGENTS.md](../../../AGENTS.md#approvals) allows; otherwise it hands the user a precise checklist. Resolved when the work is done; the answer records what was done and any resulting facts later tickets depend on (never a secret).

## Fog of war

The map is _deliberately_ incomplete: don't chart what you can't yet see. Beyond the live tickets lies the **fog of war**: the dim view of decisions and investigations you can tell are coming but can't yet pin down, because they hang on questions still open. Resolving a ticket clears the fog ahead of it, graduating whatever's now specifiable into fresh tickets, one at a time, until the way to the destination is clear and no tickets remain.

The map's **Not yet specified** section is where that dim view is written down: the suspected question, the area to revisit later. Everything here is in scope, just not sharp enough to ticket.

**Fog or ticket?** The test is whether you can state the question precisely now, _not_ whether you can answer it now.

- **Ticket when** the question is already sharp, even if it's blocked and you can't act on it yet.
- **Not yet specified when** you can't yet phrase it that sharply. Don't pre-slice the fog into ticket-sized pieces: one patch may graduate into several tickets, or none, once the frontier reaches it.

**Not yet specified** excludes what's already decided (Decisions so far), what's already a live ticket, and what's out of scope.

Keep the map bounded. Scope the destination to one shippable increment, not the whole product, and prefer a prototype over a long chain of speculative tickets: later tickets built on early assumptions go stale.

## Out of scope

Fog only ever gathers _toward_ the destination. Work beyond it is **out of scope**: it isn't fog, and it doesn't belong in **Not yet specified**. It gets its own **Out of scope** section on the map. Out-of-scope work never graduates; it returns only if the destination is redrawn, and then as a fresh map.

When a ticket that already exists turns out to sit past the destination, **close it** as not planned and leave one line in **Out of scope**: the gist plus why, linking the closed ticket. It stays out of **Decisions so far**, which records the route actually walked.

## Invocation

Two modes. Either way, **never resolve more than one ticket per session**, except research tickets.

Before any issue text goes to GitHub, check it for private names: `sh .lefthook/lib/check-private.sh text < body.md`. Wayfinder plans in this repo's own issues; that is its only outward write. Fixed scope, dates and decisions still belong in the PRD, and a map that wants to change them proposes the change to the user (see `research-the-call`) rather than recording it.

### Chart the map

User invokes with a loose idea.

1. **Name the destination.** Grill the user to pin down what this map is finding its way to: the spec, decision, or change. Read the PRD's [v0.1 scope](../../../docs/product/01_prd.md#v01-scope) and decisions first. The destination fixes the scope, so it's settled first.
2. **Map the frontier.** Grill again, **breadth-first** this time: fan out across the whole space rather than deep on any one thread, surfacing the open decisions and the first steps takeable now. **If this surfaces no fog** (the way is already clear, the whole journey small enough for one session), you don't need a map. Stop and ask the user how they'd like to proceed.
3. **Create the map** (label `wayfinder:map`): Destination and Notes filled in, Decisions-so-far empty, the fog sketched into **Not yet specified**.
4. **Create the tickets you can specify now** as sub-issues of the map, then wire blocking edges in a **second pass** (issues need numbers before they can reference each other). Write cross-references in that pass too, with real numbers: a placeholder `#<n>` auto-links to an unrelated issue.
5. **Fire the research subagents.** For each `research` ticket you just created, start a subagent with a fresh context to resolve it in parallel. If it needs to keep files, it commits them to a throwaway `agent/research-<slug>` branch, pushes it, links it from the ticket, and opens no PR: it is never merged.
6. Stop: charting is one session's work; it hand-resolves nothing.

### Work through the map

User invokes with a map (URL or number). A ticket is **optional**: without one, you pick the next decision, not the user.

1. Load the **map**: the low-res view, not every ticket body.
2. Choose the ticket. If the user named one, use it. Otherwise take the first frontier ticket in map order. **Claim it**: assign it before any work.
3. Resolve it as the type its `wayfinder:<type>` label names. Read the label, not just the body: the body never states the type. **Zoom as needed**: fetch the full body of any related or closed ticket on demand, and read whatever the map's **Notes** names.
4. Record the resolution: post the answer as a **resolution comment**, **close** the issue, and **append a context pointer** to the map's Decisions-so-far.
5. Add newly surfaced tickets (create, then wire); graduate any fog the answer has made specifiable, clearing each graduated patch from **Not yet specified** so it lives only as its new ticket. If the answer shows a ticket sits beyond the destination, **rule it out of scope**. If the decision invalidates other parts of the map, update or close those tickets and say so in a comment.

If a closed decision turns out wrong, don't design around it. Tell the user, then reopen or supersede the ticket with a comment and fix its line in Decisions so far.

The user may run unblocked tickets in parallel, so expect other sessions to be editing the map concurrently: re-read the map body right before editing it.

### When the map clears

No open tickets and no fog left means the way is clear. Say so and point the user at writing the spec or the PRD change; don't start building.
