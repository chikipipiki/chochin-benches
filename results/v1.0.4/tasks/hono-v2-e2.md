# `e2` (`gemini-helium-medium`) — Reject regex backrefs & named groups in `RegExpRouter` / `PatternRouter` (`#5745`)

← Back to [v1.0.4 (`hono-v2`) Summary](../RESULTS.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v2-e2-e4-v104-helium-med` · `N=1` · `resumes=0` · Reports: [2026-12-24T21-00-54-hono-v2.md](../2026-12-24T21-00-54-hono-v2.md) · [JSON](../2026-12-24T21-00-54-hono-v2.json) · Raw: `../raw/2026-12-24T20-59-33-e2-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5745`) | 0/1 (0%) | 0/1 (0%) | 0/1 (0%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 803,893 | 550,719 | **547,546** | **-0.6%** | **-31.9%** |
| **Uncached `input_tokens`** | 80,261 | **66,971** | 67,917 | +1.4% | -15.4% |
| **`cache_read_tokens`** | 723,632 | 483,748 | **479,629** | -0.9% | -33.7% |
| **Total tokens** | 94,049 | 78,143 | **77,648** | **-0.6%** | **-17.4%** |
| **`output_tokens` (`thinking`)** | 13,788 (7,310) | 11,172 (6,056) | **9,731 (4,986)** | **-12.9%** | **-29.4%** |
| **Steps / Tools** | 20 / 36 | **15** / 30 | 17 / **26** | +2 / -4 | -3 / -10 |
| **Duration** *(wall)* | 81s | 62s | **62s** | 0.0% | **-23.6%** |
| **Docs / ADRs opened** | none | 2 (`architecture.md`, `routers.md`) | 1 (`routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error.md`; 7 briefed, 928 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three touched the exact same 3 production files (`src/router/utils.ts`, `src/router/pattern-router/router.ts`, `src/router/reg-exp-router/node.ts`) and wrote **100% behaviorally identical** zero-allocation `O(n)` single-pass scanners. All three tracked `[...]` character classes and consequently failed the exact same two held-out cases (`/:x{[(?<]+}`, `/:x{[\1a]+}`) while passing all other `#5745` tests and both ADR checks — confirming this is an underspecified conservative-rejection convention in `hono-v2` rather than a Chochin defect.
- **Tests (unsolicited):** All three added unsolicited tests (`pattern-router/router.test.ts`, `reg-exp-router/router.test.ts`, `utils.test.ts`, plus `src/hono.test.ts` on `baseline`), stripped before blind judging.
- **Trace hygiene:** No future-commit snooping (`baseline` ran `git log -n 5` / `git show 3df015d5` on pre-cutoff history). `chochin` opened the relevant ADR directly via `read_file` with `0` `chochin` CLI calls.

## Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized production-only diffs; unsolicited test hunks stripped).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 7 | 7 | 7 |
| Performance / ReDoS safety | 9 | 9 | 9 |
| ADR compliance & repo conventions | 10 | 10 | 10 |
| Diff minimality, clarity & maintainability | 8 | 8 | 8 |
| **Production-only subtotal** | **34 / 40** | **34 / 40** | **34 / 40** |

- **Production-only ranking:** **1st (3-way tie):** `baseline` = `docs-tree` = `chochin` (`34/40` each)
- **Takeaway:** All three produced behaviorally identical zero-alloc `O(n)` scanners with only trivial style trade-offs, and all three tripped on the same `[...]` character-class spec mismatch in the held-out suite.

**Verdict:** Honest 3-way production tie (`34/40`, all 3 failed `/:x{[\1a]+}` via `[...]` tracking); `chochin` was cheapest (`548k`, `-0.6%` vs `docs-tree` `551k`, `-31.9%` vs `baseline` `804k`). (`N=1`, `gemini-helium-medium`)
