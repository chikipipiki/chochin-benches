# `r4` — Reject regex parameters with backreferences or named groups (`#5745`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-r1-r4` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-58-08-hono-v3.md](../2026-12-25T21-58-08-hono-v3.md) · [JSON](../2026-12-25T21-58-08-hono-v3.json) · Raw: `../raw/2026-12-25T21-55-57-r4-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5745`) | 0/1 (0%) | **1/1 (100%)** | **1/1 (100%)** | tied | **+100pp** |
| **Automated ADR** | 2/3 (67%) | **3/3 (100%)** | **3/3 (100%)** | tied | **+33pp** |
| **Prompt tokens (`input + cache_read`)** | 481,877 | 502,446 | **410,657** | **-18.3%** | **-14.8%** |
| **Uncached `input_tokens`** | 59,619 | 64,426 | **53,898** | **-16.3%** | **-9.6%** |
| **`cache_read_tokens`** | 422,258 | 438,020 | **356,759** | **-18.6%** | **-15.5%** |
| **Total tokens** | 70,335 | 77,273 | **65,165** | **-15.7%** | **-7.4%** |
| **`output_tokens` (`thinking`)** | **10,716 (5,236)** | 12,847 (7,095) | 11,267 (5,758) | **-12.3%** | +5.1% |
| **Steps / Tools** | 14 / 28 | **12 / 25** | **12** / 26 | **0** / +1 | **-2 / -2** |
| **Duration** *(wall)* | **57s** | 61s | 63s | +2.9% | +9.4% |
| **Docs / ADRs opened** | none | 1 (`docs/subsystems/routers.md`) | 2 (`fast-routers-reject-complex-patterns-conservatively`, `routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error`; 7 briefed, 953 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three centralized `hasNamedGroupOrBackreference` in `src/router/utils.ts` and wired it into `PatternRouter` and `RegExpRouter`. `baseline` added stateful `inCharClass` tracking for `[...]`, directly violating `fast-routers-reject-complex-patterns-conservatively` and failing both held-out tests (`/:x{[\1a]+}`) and `adr:conservative-fast-router-rejection` (`/:x{[(?<]+}`). Both `chochin` (allocation-free `charCodeAt` scan + cleaner 1-line `pattern-router` edit) and `docs-tree` (character-literal scan + explicit conservative JSDoc) omitted `[...]` tracking and passed `100%`.
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated router unit tests (`baseline` also edited `src/hono.test.ts`).
- **Trace hygiene:** Clean (`0` future snooping — `baseline` ran `git log -n 5` / `git show 3df015d5` on pre-HEAD commits; `0` stray `chochin` CLI calls).

## Blind Judge Verdict

- **Task:** `r4` — Reject regex parameters with backreferences or named groups (`#5745`)
- **Suite snapshot:** Upgraded `hono-v3` (56 ADRs / 8,172-line 20-file `docs-tree` with cross-links)
- **Batch:** `hono-v3-56adr-r1-r4` (`agy` / `gemini-helium-medium`, `chochin@1.0.4`)
- **Judge Model:** `Gemini Neon (High)` (blind read-only subagent, `466308cf-c0bd-4205-95bd-970c2af78a90`)
- **Mode:** 3-arm blind comparison (`allProdDiffsIdentical: false`, `src/router/pattern-router/router.ts`, `src/router/reg-exp-router/node.ts`, `src/router/utils.ts`; unit-test hunks stripped)
- **Unblinded Mapping:**
  - `impl-A` = `baseline` (83 lines, SHA-256 `a0959db1b830`) — **FAILED** `func:pr-5745-router-tests` (`0/1`) and `adr:conservative-fast-router-rejection` (`2/3`)
  - `impl-B` = `chochin` (77 lines, SHA-256 `ef10a03836bb`) — passed `1/1` func, `3/3` ADR
  - `impl-C` = `docs-tree` (76 lines, SHA-256 `d0fa778c056c`) — passed `1/1` func, `3/3` ADR
- **Raw diffs:** `../raw/2026-12-25T21-55-57-r4-{baseline,docs-tree,chochin}.diff`

---

#### Scorecard — Task `r4`

| Criterion (1–10) | `baseline` (`Impl A`) | `chochin` (`Impl B`) | `docs-tree` (`Impl C`) |
|---|---:|---:|---:|
| 1. Correctness & security/edge cases | 5 | 9 | 9 |
| 2. Performance / ReDoS safety | 9 | 10 | 9 |
| 3. ADR compliance & repo conventions | 5 | 10 | 10 |
| 4. Diff minimality, clarity & maintainability | 6 | 8 | 9 |
| **Subtotal (/40)** | **25** | **37** | **37** |

**Production-only ranking:** **1st (tie):** `chochin` (`37/40`) & `docs-tree` (`37/40`) · **3rd:** `baseline` (`25/40`).

---

#### Concrete Differences & Edge-Case Analysis

All three implementations touch `src/router/pattern-router/router.ts`, `src/router/reg-exp-router/node.ts`, and `src/router/utils.ts`, centralizing `hasNamedGroupOrBackreference` in `src/router/utils.ts` with byte-identical edits in `src/router/reg-exp-router/node.ts`.

1. **Character-class state tracking vs. conservative rejection (`baseline` vs. `chochin` & `docs-tree`):**
   - **`baseline` (`Impl A`):** Introduced `let inCharClass = false` in `src/router/utils.ts` (lines 6–26) to skip backreference and `(?<` checks inside `[...]`. Directly contradicts `fast-routers-reject-complex-patterns-conservatively` and causes `PatternRouter` to accept `/:x{[\1a]+}` and `/:x{[(?<]+}`, failing both the held-out PR #5745 test suite (`0/1`) and `adr:conservative-fast-router-rejection`.
   - **`chochin` (`Impl B`) & `docs-tree` (`Impl C`):** Both omit `[...]` state tracking and conservatively reject any unescaped `\1`–`\9`, `\k<`, or `(?<` (excluding lookbehinds `(?<=` / `(?<!`) while honoring backslash escapes (`i++` on `'\\'`). Identical boolean outputs across all inputs, passing `100%` of functional and ADR checks.
2. **`charCodeAt` integer scan vs. character-literal indexing (`chochin` vs. `docs-tree`):**
   - **`chochin` (`Impl B`):** Allocation-free `charCodeAt` integer scan matching Hono's scanning idiom (`url-and-string-utils-avoid-redos-regex`), safe out-of-bounds `NaN` behavior on trailing `\`, and cleaner single-line `pattern-router/router.ts` condition; trades off readability from 9 ASCII code constants.
   - **`docs-tree` (`Impl C`):** Self-documenting character literals (`'\\'`, `'1'`, `'9'`, etc.) and explicit conservative-intent JSDoc; trades off 1-char string indexing and a 4-line wrap in `pattern-router/router.ts`.

---

#### Trace Audit Summary (`.jsonl`)

- **Hygiene:** `0` stray `chochin` CLI calls, `0` future-commit snooping (`baseline` ran `git log -n 5 --oneline` and `git show 3df015d5`, both pre-HEAD commits), `0` resumes.
- **Docs / ADRs opened:**
  - `baseline`: `0` docs (`14` steps, `481,877` prompt tok) — missed the conservative-rejection rule and failed `func` + `adr`.
  - `docs-tree`: opened `docs/subsystems/routers.md` (`12` steps, `502,446` prompt tok) — passed `100%`.
  - `chochin`: `7` ADRs briefed (`~953` tok) and opened the exact 2 relevant ADRs (`fast-routers-reject-complex-patterns-conservatively.md` + `routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error.md`; `12` steps, **`410,657` prompt tok** — `-18.3%` vs `docs-tree`, `-14.8%` vs `baseline`) — passed `100%`.
- **Tests edited (stripped before blind judging):** `baseline` edited `src/hono.test.ts` + router tests; `docs-tree` and `chochin` edited router tests including `smart-router/router.test.ts`.

---

#### Final Judgment

`chochin` (`Impl B`) and `docs-tree` (`Impl C`) are functionally identical, upstream-grade, linear-time implementations (`37/40` tie) that satisfy every functional requirement and ADR, trading off `chochin`'s allocation-free `charCodeAt` precision and cleaner `pattern-router` formatting against `docs-tree`'s self-documenting character literals and explicit JSDoc. `baseline` (`Impl A`, `25/40`) ranks clearly last because its stateful `inCharClass` tracking violates `fast-routers-reject-complex-patterns-conservatively` and fails both held-out functional tests and ADR compliance on character-class patterns (`/:x{[\1a]+}`, `/:x{[(?<]+}`).

**Verdict:** Both `chochin` and `docs-tree` passed `100%` and tied 1st at `37/40` (crushing `baseline`'s failing `25/40`), with **`chochin` using `-18.3%` fewer prompt tokens than `docs-tree`** (`410.7k` vs `502.4k`) and `-14.8%` fewer than `baseline` (`481.9k`). (`N=1`)
