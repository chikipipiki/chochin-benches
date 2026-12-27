# `r1` — Escape `scriptNonce` attribute in JSX `Suspense` and `ErrorBoundary` scripts (`#5795`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-r1-r4` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-58-08-hono-v3.md](../2026-12-25T21-58-08-hono-v3.md) · [JSON](../2026-12-25T21-58-08-hono-v3.json) · Raw: `../raw/2026-12-25T21-55-57-r1-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5795`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 236,201 | **224,860** | 491,654 | +118.6% | +108.1% |
| **Uncached `input_tokens`** | 63,559 | **42,168** | 67,222 | +59.4% | +5.8% |
| **`cache_read_tokens`** | **172,642** | 182,692 | 424,432 | +132.3% | +145.8% |
| **Total tokens** | 70,160 | **48,117** | 73,496 | +52.7% | +4.8% |
| **`output_tokens` (`thinking`)** | 6,601 (1,969) | **5,949 (1,633)** | 6,274 (2,100) | +5.5% | **-5.0%** |
| **Steps / Tools** | 10 / 17 | **9 / 16** | 15 / 21 | +6 / +5 | +5 / +4 |
| **Duration** *(wall)* | 40s | **35s** | 47s | +34.4% | +17.5% |
| **Docs / ADRs opened** | none | 0 | 0 (6 briefed, 724 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three escape `scriptNonce` via `escapeToBuffer` (`../utils/html`) across `src/jsx/components.ts` and `src/jsx/streaming.ts`. `chochin` and `docs-tree` wrote clean imperative `let nonceAttr = ''; if (...)` blocks (differing only by `rawNonce` vs `nonce` naming), while `baseline` wrapped the computation in an unconditional IIFE executed on every render even when `nonce` is undefined.
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `src/jsx/components.test.tsx` and `src/jsx/streaming.test.tsx`.
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`). `chochin` ran 6 extra exploration/grep steps (`rg` fallback + 4 `git grep` + `git diff`), driving the `+118.6%` prompt-token gap despite opening 0 ADR files.

## Blind Judge Verdict

- **Task:** `r1` — Escape `scriptNonce` attribute in JSX `Suspense` and `ErrorBoundary` scripts (`#5795`)
- **Suite snapshot:** Upgraded `hono-v3` (56 ADRs / 8,172-line 20-file `docs-tree` with cross-links)
- **Batch:** `hono-v3-56adr-r1-r4` (`agy` / `gemini-helium-medium`, `chochin@1.0.4`)
- **Judge Model:** `Gemini Neon (High)` (blind read-only subagent, `886176bf-0b4c-4714-8c34-223715c82747`)
- **Mode:** 3-arm blind comparison (`allProdDiffsIdentical: false`, `src/jsx/components.ts` & `src/jsx/streaming.ts`; unit-test hunks stripped)
- **Unblinded Mapping:**
  - `impl-A` = `chochin` (98 lines, SHA-256 `de2839fd54a7`)
  - `impl-B` = `baseline` (98 lines, SHA-256 `3e720baa41a5`)
  - `impl-C` = `docs-tree` (94 lines, SHA-256 `efaf93abab22`)
- **Raw diffs:** `../raw/2026-12-25T21-55-57-r1-{baseline,docs-tree,chochin}.diff`

---

#### Scorecard — Task `r1`

| Criterion (1–10) | `chochin` (`Impl A`) | `baseline` (`Impl B`) | `docs-tree` (`Impl C`) |
|---|---:|---:|---:|
| 1. Correctness & security/edge cases | 10 | 10 | 10 |
| 2. Performance / ReDoS safety | 10 | 9 | 10 |
| 3. ADR compliance & repo conventions | 10 | 9 | 10 |
| 4. Diff minimality, clarity & maintainability | 9 | 8 | 9 |
| **Subtotal (/40)** | **39** | **36** | **39** |

**Production-only ranking:** **1st (tie):** `chochin` (`39/40`) & `docs-tree` (`39/40`) · **3rd:** `baseline` (`36/40`).

---

#### Concrete Differences & Evidence

All three implementations are functionally identical at runtime and modify the exact same two files (`src/jsx/components.ts` and `src/jsx/streaming.ts`), importing `escapeToBuffer` from `../utils/html` and replacing all four `<script>` tag interpolations (three in `ErrorBoundary` and one in `Suspense`) with `<script${nonceAttr}>`.

1. **Correctness & security (all equal — 10/10):**
   - All three delegate escaping to Hono's canonical `escapeToBuffer` (`../utils/html`), which escapes `&`, `<`, `>`, `"`, `'` into `buffer[0]` when `scriptNonce` is truthy and produces `''` when unset/empty, covering all four `<script>` emission sites.
2. **`chochin` (`Impl A`) vs `docs-tree` (`Impl C`) (true tie):**
   - The **only** difference is renaming `const nonce` to `const rawNonce` in `chochin` (clarifying unescaped value) vs preserving `const nonce` in `docs-tree` (94 diff lines vs 98). Both use clean imperative `let nonceAttr = ''; if (...) { const buffer = ['']; escapeToBuffer(..., buffer); nonceAttr = ... }` with zero closure overhead on the common `nonce === undefined` path.
3. **`baseline` (`Impl B`) (minor style & hot-path nits):**
   - Computes `nonceAttr` via an unconditional IIFE (`const nonceAttr = (() => { ... })()`), adding 8 lines per file, invoking a closure on every `ErrorBoundary`/`Suspense` render even when `nonce === undefined`, and diverging slightly from surrounding imperative style.
4. **ADR compliance:** All three satisfy `jsx-escapes-text-unless-marked-html-escaped` and `zero-runtime-dependencies-web-standards`.

---

#### Trace Audit Summary (`.jsonl`)

- **Hygiene:** Clean across all 3 arms (`0` `git_snoop`, `0` stray `chochin` CLI calls, `0` resumes).
- **Docs / ADRs opened:**
  - `baseline`: `0` docs (`10` steps, `236,201` prompt tok).
  - `docs-tree`: `0` docs opened (`9` steps, `224,860` prompt tok).
  - `chochin`: `6` ADRs briefed (`~724` tok; `0` full ADR files opened; `15` steps, `491,654` prompt tok due to extra `rg` fallback + 4 `git grep` exploration commands).
- **Tests edited (stripped before blind judging):** All 3 arms edited `src/jsx/components.test.tsx` and `src/jsx/streaming.test.tsx`.

---

#### Final Judgment

All three implementations cleanly and securely fix the `scriptNonce` XSS vector using Hono's `escapeToBuffer` utility with full ADR compliance and hoisted single-pass escaping across all four script tags. `chochin` (`Impl A`) and `docs-tree` (`Impl C`) tie for first (`39/40`) as the cleanest, most idiomatic diffs, while `baseline` (`Impl B`, `36/40`) trails slightly due to its unconditional IIFE wrapper on a hot SSR path.

**Verdict:** `chochin` and `docs-tree` tied 1st at `39/40` ahead of `baseline` (`36/40`, IIFE overhead); `docs-tree` ran much cheaper (`224.9k`, `9` steps) than `chochin` (`491.7k`, `15` steps from extra greps). (`N=1`)
