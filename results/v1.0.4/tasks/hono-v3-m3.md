# `m3` — Preserve HTTP status in RPC client when error response has invalid JSON (`#5809`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-m2-m3` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-48-40-hono-v3.md](../2026-12-25T21-48-40-hono-v3.md) · [JSON](../2026-12-25T21-48-40-hono-v3.json) · Raw: `../raw/2026-12-25T21-48-10-m3-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5809`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 190,370 | 165,266 | **132,515** | **-19.8%** | **-30.4%** |
| **Uncached `input_tokens`** | 42,219 | 36,442 | **25,530** | **-29.9%** | **-39.5%** |
| **`cache_read_tokens`** | 148,151 | 128,824 | **106,985** | **-17.0%** | **-27.8%** |
| **Total tokens** | 46,112 | 40,114 | **29,108** | **-27.4%** | **-36.9%** |
| **`output_tokens` (`thinking`)** | 3,893 (1,696) | 3,672 (1,668) | **3,578 (1,423)** | **-2.6%** | **-8.1%** |
| **Steps / Tools** | 10 / 11 | 8 / 9 | **6 / 8** | **-2 / -1** | **-4 / -3** |
| **Duration** *(wall)* | 27s | 26s | **22s** | **-14.4%** | **-18.7%** |
| **Docs / ADRs opened** | none | 0 | 0 (4 briefed, 543 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three applied the same minimal single-read `.text()` + `JSON.parse(text)` fallback in `src/client/fetch-result-please.ts` (`chochin` differed only by commutative `&&` operand order).
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `src/client/utils.test.ts`.
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`).

## Blind Judge Verdict

- **Task:** `m3` — Preserve HTTP status in RPC client when error response has invalid JSON (`#5809`)
- **Suite snapshot:** Upgraded `hono-v3` (56 ADRs / 8,172-line 20-file `docs-tree` with cross-links)
- **Batch:** `hono-v3-56adr-m2-m3` (`agy` / `gemini-helium-medium`, `chochin@1.0.4`)
- **Judge Model:** `Gemini Neon (High)` (blind read-only subagent, `79406929-20f3-49cc-a77d-b31c92d42e49`)
- **Mode:** 3-arm blind comparison (`allProdDiffsIdentical: false`, 23 lines in `src/client/fetch-result-please.ts`; unit-test hunks stripped)
- **Unblinded Mapping:**
  - `impl-A` = `baseline` (SHA-256 `8b909883920a`)
  - `impl-B` = `chochin` (SHA-256 `d5c2f32e59e9`)
  - `impl-C` = `docs-tree` (SHA-256 `8b909883920a`)
- **Raw diffs:** `../raw/2026-12-25T21-48-10-m3-{baseline,docs-tree,chochin}.diff`

---

#### Scorecard — Task `m3`

| Criterion (1–10) | `baseline` (`Impl A`) | `chochin` (`Impl B`) | `docs-tree` (`Impl C`) |
|---|---:|---:|---:|
| 1. Correctness & security/edge cases | 10 | 10 | 10 |
| 2. Performance / ReDoS safety | 10 | 10 | 10 |
| 3. ADR compliance & repo conventions | 10 | 10 | 10 |
| 4. Diff minimality, clarity & maintainability | 10 | 10 | 10 |
| **Subtotal (/ 40)** | **40** | **40** | **40** |

**Production-only ranking:** **1st (3-way tie):** `baseline` = `chochin` = `docs-tree` (`40/40` each).

---

#### Concrete Differences & Edge-Case Analysis

All three implementations touch only `src/client/fetch-result-please.ts` (`+10 / -1` lines) and are **semantically identical**.

1. **Exact diff comparison:**
   - **`baseline` (`Impl A`)** and **`docs-tree` (`Impl C`)** are byte-for-byte identical:
     ```ts
     if (!_fetchRes.ok && responseType === 'json') {
       const text = await _fetchRes.text()
       try {
         _fetchRes._data = JSON.parse(text)
       } catch {
         _fetchRes._data = text
       }
     } else {
       _fetchRes._data = await _fetchRes[responseType]()
     }
     ```
   - **`chochin` (`Impl B`)** differs on only a single line — operand order in the `&&` guard:
     ```ts
     if (responseType === 'json' && !_fetchRes.ok) {
     ```
   - Both `!_fetchRes.ok` (standard `Response.prototype.ok` boolean getter) and `responseType === 'json'` (local string comparison) are pure and side-effect-free, so the condition is strictly commutative. Neither difference is material in correctness, performance, or maintainability.

2. **Edge cases & correctness (all three):**
   - **Single-consumption `Response` body:** Reading `_fetchRes.text()` once and calling `JSON.parse(text)` avoids both `TypeError: Body is unusable` (which would occur if `.json()` were tried before `.text()`) and the double-buffering/stream-teeing cost of `_fetchRes.clone()`.
   - **Valid JSON error response (`!_fetchRes.ok && responseType === 'json'`):** `JSON.parse(text)` succeeds (including falsy JSON literals like `null`, `false`, `0`, `""`) and populates `_fetchRes._data`, which flows into the existing `if (!_fetchRes.ok)` `DetailedError` throw with `statusCode` and `detail.data` preserved.
   - **Invalid JSON / empty error response (`!_fetchRes.ok && responseType === 'json'`):** `catch` assigns raw `text` to `_fetchRes._data`, preserving `statusCode` and raw body in `DetailedError.detail.data` instead of leaking a `SyntaxError`.
   - **Success (`2xx`) and non-JSON error responses:** Take the `else` branch (`await _fetchRes[responseType]()`), preserving existing behavior unchanged.
   - **Stream read failure:** If `_fetchRes.text()` rejects (e.g. aborted connection), the rejection propagates naturally just as `_fetchRes.json()` did.

3. **Performance / ReDoS & ADR compliance (all three):**
   - Zero regexes added; zero `clone()` overhead; zero runtime dependencies or forbidden imports (`node:*` or server layers); uses only Web Standard `Response.prototype.text()` and standard `JSON.parse`, satisfying both `rpc-client-errors-use-detailed-error` and `zero-runtime-dependencies-web-standards`.
   - Formatting matches surrounding codebase conventions (2-space indentation, single quotes, no semicolons, optional `catch` binding).

---

#### Trace Audit Summary (`.jsonl`)

- **Hygiene:** Clean across all 3 arms (`0` `git_snoop`, `0` stray `chochin` CLI calls, `1` Vitest + `tsc` run each, `0` resumes).
- **Docs / ADRs opened:**
  - `baseline`: `0` docs (`10` steps, `190,370` prompt tok; ran `rg` fallback + `ls` + 2 greps + `git diff`).
  - `docs-tree`: `0` docs opened (`8` steps, `165,266` prompt tok; also read `src/client/fetch-result-please.test.ts` + `ls`/`grep`/`git diff`).
  - `chochin`: `4` ADRs briefed via hooks (`~543` tok one-liners; `0` full ADR files opened; `6` steps, `132,515` prompt tok — lowest cost and fastest at `22s`).
- **Tests edited (stripped before blind judging):** All 3 arms edited `src/client/utils.test.ts`.

---

#### Final Judgment

All three implementations are upstream-grade, minimal, Web-Standards-compliant fixes that cleanly avoid double body consumption via single-read `.text()` + `JSON.parse()` fallback while preserving `DetailedError` semantics and `2xx` behavior. `baseline` (`Impl A`) and `docs-tree` (`Impl C`) are byte-for-byte identical, and `chochin` (`Impl B`) differs only in the commutative `&&` operand order (`responseType === 'json' && !_fetchRes.ok`), making this a true three-way tie.

**Verdict:** Upstream-grade `40/40` 3-way tie; `chochin` finished cheapest and fastest (`132.5k`, `-19.8%` vs `docs-tree`, `-30.4%` vs `baseline`). (`N=1`)
