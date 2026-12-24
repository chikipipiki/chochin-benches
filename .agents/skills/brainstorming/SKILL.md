---
name: brainstorming
description: >-
  Guides structured pre-implementation alignment (explore, question, propose, design, spec, sign-off)
  before writing code or docs. Use when the user requests a non-trivial feature, design, schema, API,
  or change whose approach or scope is not yet settled. Skip for fully specified, low-blast-radius
  changes such as typos, renames, or unambiguous one-line fixes.
---

# Brainstorming

## Overview

On non-trivial work, align on **what** and **how** before building. Rework from confidently building the wrong thing costs far more than a few questions up front.

This is a discipline skill. The failures it prevents sit at both ends of the work: starting to build before the approach is settled, and — once building — widening the task past what was asked, re-checking work already done, fanning out to agents that cost more than the reading they save, and burying the one decision that matters in an exhaustive writeup.

## The Iron Law

```
NO IMPLEMENTATION BEFORE SIGN-OFF
```

On non-trivial work, do not write production code or docs until the user has signed off on an approach. Reading code, docs, and running existing code to understand the system is allowed — producing the deliverable is not.

**Following the letter while violating the spirit still counts as violating it.** "I'll just scaffold it," "a quick first pass," and "I'll refactor after they see it" are not exemptions.

## When to Use

**Use when:**
- The request has more than one reasonable approach
- Scope, requirements, or constraints are ambiguous
- The change is hard to reverse or spans many files

**Skip only when there is genuinely nothing to decide** — the change is fully specified, unambiguous, and low blast radius (one-line fix, rename, typo, a bug with one correct fix). The test is not "it feels simple"; it is "every choice is already pinned down." If you would have to *guess* any parameter, scope, or shape, it is not skippable.

## Decompose Oversized Requests

If the request spans multiple independent subsystems ("a platform with chat, billing, and analytics"), flag that *before* refining any details — don't spend questions on something that first needs splitting. Name the independent pieces, how they relate, and the build order; then brainstorm the first piece through the workflow below. Each piece gets its own pass.

## The Workflow

Run in order. Each gate is the user's, not yours.

1. **Explore** — map the system before proposing. Read the relevant code, docs, and active rules directly. When the work extends an existing unit, also check *how healthy that unit already is* (see "Design-Health Gate").
2. **Question** — resolve ambiguity, one question at a time (see below).
3. **Propose** — present the approach with a clear recommendation, not a menu.
4. **Design** — once the approach is chosen, lay out the concrete shape (files, types, interfaces). Apply the Design-Health Gate before this design can proceed.
5. **Spec** — restate the agreed design tightly. State open items explicitly; never hand over placeholders or TBDs for sign-off. When the repo tracks ADRs (e.g., `.chochin.yaml`), end the spec with this block, every line filled:

   ```
   **ADRs**
   - Relies on: `<slug>` — <what it holds the design to>   (one line per record, undecided ones included; or "none")
   - Records: `<new-slug>` — <the decision it settles, one sentence>   (or "none")
   - Supersedes: `<slug>`   (or "none")
   - Keywords: `<word>` → `<tag>`, found via `<slug>`   (or "none")
   ```

   Fill "Relies on" from the records that apply to the touched paths and a search of the records for the mechanism. A design that settles something someone could reinvent or undo names the slug it will be recorded under; the `maintain` skill (`/chochin:maintain`) writes it on sign-off. "Keywords" lists words a search reported as "Not keywords" that led to a record found another way; add them on sign-off too (`/chochin:maintain` flow 8).
6. **Sign-off** — get an explicit "yes" before writing anything.
7. **Build** — implement the signed-off design end to end, held to the repo's active coding and design rules. Run the relevant deterministic checks (tests, lint, build) once to confirm it works; working correctly is the definition of done, not a separate step bolted on afterward.

## Ask One Question at a Time

Ask exactly one question, wait for the answer, then ask the next — each answer shapes the next question. Lead with your recommended option and why.

```
✅ "Auth: I'd reuse the existing JWT middleware rather than add a layer — agree?"  → wait → next question
❌ "What auth? Which DB? Error format? Pagination? Caching?"  (all at once)
```

Batched question lists force the user to triage and bury the decision that actually matters. Resist the pull to batch even when several questions feel ready at once.

## Propose One Pick, Not a Menu

A proposal is four things, in this order:

1. The approach you would take.
2. One sentence on why it fits this codebase.
3. The one real alternative, named — not expanded into its own paragraph.
4. The question that turns it into a decision.

```
"I'd extend the existing RateLimiter rather than add a second middleware —
all API routes already pass through it, so limits stay enforced in one place.
The alternative is a separate per-endpoint limiter, which isolates config but
splits quota tracking across two code paths. Extend it?"
```

The user can redirect. A survey of every option with no opinion pushes the decision back onto them.

## Scope to the Request

Solve the problem asked, at the scope intended. Surface incidental findings as an opt-in FYI — don't fold your own discoveries into the task or silently "resolve everything." When a better or wider approach exists, say so in a sentence and let the user decide, rather than quietly narrowing, widening, or transforming the work. Finish the whole task; if part of it is blocked, do the rest and say plainly what is missing and why.

## Design-Health Gate

**Never silently pile on.** When your change adds another responsibility to a unit that already carries several — class, component, module, hook, reducer, service, contract, in any layer — say so before building. One unit, one reason to change (cohesion).

Raising it is one sentence: name the accumulation, name the boundary you would draw, and let the user choose. **Do not extract, split, or relocate as a default** — that widens the task past what was asked. A reasoned "not this time" is a valid outcome; the boundary never being raised is not.

Splitting a unit that is *already* overloaded responds to accumulation that exists. Speculative extensibility — seams, config, or abstraction for variation the requirement doesn't have — stays forbidden either way.

## Delegating Exploration

Delegate only wide, independent reading: a multi-file sweep across areas you would otherwise read serially. Prefer a read-only subagent pinned to a cheaper model (e.g., `research` on `flash`/`flash_lite` in `agy`, or a lightweight read-only subagent in Claude Code) — do not fork the current high-effort session, which costs more than the reading it saves.

Never delegate the questions, the proposal, the design, or a check of your own work. If one agent will do, use one; keep spawn counts low.

Subagents return findings. You apply every edit yourself.

## Rationalization Table

| Excuse | Reality |
|--------|---------|
| "It's faster to just build it" | Building the wrong thing is the slowest path. Minutes of questions save hours of rework. |
| "The approach is obvious" | Obvious to you ≠ what the user wants. Confirm the fork, then build. |
| "I'll show a draft and adjust" | A draft anchors the user on your guess and wastes the build. Align first. |
| "Batching questions is efficient" | Batching buries the load-bearing question and forces triage. One at a time. |
| "Extracting it now is cleaner" | Cleaner is not the ask. Raise the boundary in a sentence; the user decides whether it's in scope. |
| "Let me re-read everything I wrote" | Run deterministic checks (tests, lint, build) once; skip redundant mental re-reads of work you just verified. |
| "I'll fan this out to subagents" | Each agent costs a full context to brief and a report to read. If a handful of tool calls would do it, do it. |
| "Big task, so I should produce a lot" | Scope is set by the request, not by how much you can generate — and that includes the writeup. |
| "It's too simple to need a design" | Simple tasks are where unexamined assumptions waste the most work. If anything is unpinned, confirm it — the design can be one sentence. |
| "The user said 'just do it'" | Impatience isn't a spec. If a real choice remains (which columns? what scope?), surface it in one quick question, then go. |

## Stop Conditions

Pause and return to the workflow if you are about to:
- Write code or docs for a shape not yet signed off ("just get something on the page")
- Pick between approaches silently or present options without a recommendation
- Ask a second question before the first is answered
- Add a responsibility to an overloaded unit without naming the boundary, or extract/refactor unasked
- Spawn a subagent for reading you could finish in a few direct tool calls
