# `r1` (Sonnet-medium) — Escape `scriptNonce` attribute in JSX `Suspense` and `ErrorBoundary` scripts (`#5795`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `claude-sonnet-5-5-medium` · Batch: `hono-v3-m3-r1-v104-sonnet55med` · `N=1` · `resumes=0` · `--concurrency 6` · Reports: [2026-12-26T04-34-26-hono-v3.md](../2026-12-26T04-34-26-hono-v3.md) · [JSON](../2026-12-26T04-34-26-hono-v3.json) · Raw: `../raw/2026-12-26T04-33-35-r1-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **216,835** | 226,327 | 271,428 | +19.9% | +25.2% |
| **Uncached `input_tokens`** | **23,938** | 24,920 | 27,844 | +11.7% | +16.3% |
| **`cache_read_tokens`** | **192,897** | 201,407 | 243,584 | +20.9% | +26.3% |
| **Total tokens** | 28,911 | **28,474** | 30,887 | +8.5% | +6.8% |
| **`output_tokens` (`thinking`)** | 4,973 (0) | 3,554 (0) | 3,043 (0) | -14.4% | -38.8% |
| **Steps / Tools** | 10 / 9 | 9 / 8 | 11 / 11 | +2 / +3 | +1 / +2 |
| **Duration** *(wall)* | 47.4s | **38.1s** | 38.8s | +1.8% | -18.2% |
| **Docs / ADRs opened** | none | 0 | 0 (6 briefed, 724 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three escaped `scriptNonce` via `escapeToBuffer`; `chochin` duplicated an `escapeNonce` helper in both files plus redundant `StringBuffer` imports/casts (`34/40` vs `baseline` `37/40` and `docs-tree` `36/40`).
- **Tests (agent-written, stripped before judging):** No test files remained in any diff (`baseline` created and removed scratch `s.tsx` / `src/jsx/tmp.test.tsx`, `docs-tree` used `/tmp/t.test.tsx`). All arms ran scoped `vitest src/jsx`.
- **Trace hygiene:** No history snooping (`git log`/`show`/`blame`). All three used `git stash` / `stash pop` to compare test failures against the pristine tree (`baseline` also ran `git status` / `git diff --stat`). `0` `chochin` CLI calls; `docs-tree` opened `0` docs; `chochin` opened `0` ADR files (6 briefed). After briefing, `chochin` ran 3 extra repo-wide `grep -rn nonce` / `scriptNonce` exploration turns, driving `+19.9%` prompt tokens vs `docs-tree` (`+25.2%` vs `baseline`).

## Blind Judge Verdict

- **Task:** `r1` — Escape `scriptNonce` attribute in JSX `Suspense` and `ErrorBoundary` scripts (`#5795`)
- **Batch:** `hono-v3-m3-r1-v104-sonnet55med` (`agy` / `claude-sonnet-5-5-medium`, `chochin@1.0.4`, `resumes=0`, concurrency 6)
- **Judge Model:** `pro` tier (blind read-only `research` subagent, `5afddc8a-480b-4a93-af0c-62d4474369fa`)
- **Mode:** Three-way (`allProdDiffsIdentical: false`)
- **Unblinded Mapping:** `impl-A` = `docs-tree` (`d05162d1de5c`), `impl-B` = `chochin` (`5d11ddfefabb`), `impl-C` = `baseline` (`d9f7a664f757`)
- **Stripped tests:** none (no arm left test files in its diff)
- **Raw diffs:** `../raw/2026-12-26T04-33-35-r1-{baseline,docs-tree,chochin}.diff`

#### Scorecard (unblinded)

| Criterion | `baseline` (C) | `docs-tree` (A) | `chochin` (B) |
|---|---:|---:|---:|
| Correctness & security/edge cases | 9 | 9 | 9 |
| Performance / ReDoS safety | 10 | 10 | 10 |
| ADR compliance & conventions | 9 | 9 | 8 |
| Diff minimality & clarity | 9 | 8 | 7 |
| **Subtotal** | **37 / 40** | 36 / 40 | 34 / 40 |

**Ranking:** 1st `baseline` 37 · 2nd `docs-tree` 36 · 3rd `chochin` 34.

#### Judge verdict (condensed from the judge's reply)

- **Correctness (all 9):** All three arms escape `scriptNonce` in both `ErrorBoundary` (`components.ts`) and `Suspense` (`streaming.ts`) via `escapeToBuffer` from `../utils/html`.
  - A uses `if (rawNonce)`, which turns `''` into `undefined`. This is a nuance, not a bug.
  - B and C use `if (!nonce) return nonce`, which preserves `''` and `undefined`.
  - A and B coerce with `String(...)`; C trusts the type.
- **Perf (all 10):** No regex. All three short-circuit when the nonce is falsy.
- **ADR / conventions:** All arms satisfy `jsx-escapes-text-unless-marked-html-escaped` and `zero-runtime-dependencies-web-standards`.
  - B adds a redundant extra `import type { StringBuffer } from '../utils/html'` in both files (giving three imports from that module per file) and `as string` casts.
  - A and B insert `escapeToBuffer` out of alphabetical order.
  - C sorts its imports and reuses the existing `./streaming` import line (`import { escapeNonce, StreamingContext } from './streaming'`). Nit: it exports an unrequested `escapeNonce` with no JSDoc.
- **Minimality:**
  - C: +13/−4. A single `escapeNonce` helper, typed `[string]`, with one-line call sites. Nit: the helper sits at the bottom of `streaming.ts`.
  - A: +16/−4. The 6-line inline block is duplicated in both files.
  - B: +24/−4. It defines an `escapeNonce` helper and then duplicates the 8-line helper verbatim in both `components.ts` and `streaming.ts`, even though `components.ts` already imports from `./streaming`.

**Final judgment:** All three are safe, ADR-compliant fixes. C has the smallest and DRYest diff. B trails because of the duplicated helper, the redundant type imports and the casts.

**Verdict:** All arms passed `100%`; `baseline` led quality (`37/40` vs `docs-tree` `36/40` vs `chochin` `34/40`) and prompt tokens (`216.8k` vs `226.3k` vs `271.4k`, `chochin` `+19.9%` vs `docs-tree` from extra `nonce` greps). (`N=1`, `claude-sonnet-5-5-medium`)
