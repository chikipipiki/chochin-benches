# `m3` (Sonnet-medium, `N=2`) — Preserve HTTP status in RPC client when error response has invalid JSON (`#5809`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `claude-sonnet-5-5-medium` · Batches: `hono-v3-m3-r1-v104-sonnet55med` (Run 1), `hono-v3-m3-v104-sonnet55med-r2` (Run 2) · `N=2` · `resumes=0` · Reports: [Run 1](../2026-12-26T04-34-26-hono-v3.md) ([JSON](../2026-12-26T04-34-26-hono-v3.json)) · [Run 2](../2026-12-26T20-38-36-hono-v3.md) ([JSON](../2026-12-26T20-38-36-hono-v3.json)) · Raw: `../raw/2026-12-26T{04-33-35,20-38-09}-m3-*.{diff,jsonl}`*

## Metrics

*(Cumulative rates for `Functional` / `Automated ADR`; 2-run averages elsewhere.)*

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` (2/2) | `ok` (2/2) | `ok` (2/2) | — | — |
| **Functional** (`vitest`, `#5809`) | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **93,747** | 117,535 | 171,619 | +46.0% | +83.1% |
| **Uncached `input_tokens`** | **13,482** | 17,819 | 22,905 | +28.5% | +69.9% |
| **`cache_read_tokens`** | **80,265** | 99,716 | 148,714 | +49.1% | +85.3% |
| **Total tokens** | **15,080** | 19,691 | 25,344 | +28.7% | +68.1% |
| **`output_tokens` (`thinking`)** | **1,598 (0)** | 1,872 (0) | 2,439 (0) | +30.3% | +52.6% |
| **Steps / Tools** | **5 / 4** | 5 / 4 | 7.5 / 6.5 | +2.5 / +2.5 | +2.5 / +2.5 |
| **Duration** *(wall)* | **18.1s** | 18.5s | 26.0s | +40.5% | +44.2% |
| **Docs / ADRs opened** | none | 0 | 1 via `chochin show` each run (4 briefed, 543 est. tok) | — | — |

<details>
<summary>Per-run breakdown (N=2)</summary>

| Run | Batch | Arm | Func | Auto ADR | Prompt Tok | Total Tok | Steps / Tools | Dur | Notes |
|---:|---|---|---:|---:|---:|---:|---:|---:|---|
| 1 | `hono-v3-m3-r1-v104-sonnet55med` | `baseline` | 1/1 | 1/1 | 94,388 | 15,411 | 5 / 4 | 18.5s | python in-place edit, no tests |
| 1 | `hono-v3-m3-r1-v104-sonnet55med` | `docs-tree` | 1/1 | 1/1 | 142,611 | 20,531 | 6 / 5 | 21.0s | new `fetch-result-please.test.ts` |
| 1 | `hono-v3-m3-r1-v104-sonnet55med` | `chochin` | 1/1 | 1/1 | 184,608 | 25,782 | 8 / 7 | 27.2s | `chochin show` + appended `utils.test.ts` + `vitest`/`tsc` |
| 2 | `hono-v3-m3-v104-sonnet55med-r2` | `baseline` | 1/1 | 1/1 | 93,105 | 14,748 | 5 / 4 | 17.6s | python in-place edit, no tests |
| 2 | `hono-v3-m3-v104-sonnet55med-r2` | `docs-tree` | 1/1 | 1/1 | 92,458 | 18,851 | 4 / 3 | 16.1s | python in-place edit, no tests |
| 2 | `hono-v3-m3-v104-sonnet55med-r2` | `chochin` | 1/1 | 1/1 | 158,630 | 24,905 | 7 / 6 | 24.8s | `chochin show` + `vitest`/`tsc` + `/tmp/t.test.ts` |

</details>

## Diff & Trace Audit

- **Code:** Same `text()` + `JSON.parse` fallback in `src/client/fetch-result-please.ts` across all runs (`baseline` = `docs-tree` byte-identical; `chochin` +1 explanatory comment).
- **Tests (stripped before judging):** In Run 1, `docs-tree` created `src/client/fetch-result-please.test.ts` and `chochin` appended to `src/client/utils.test.ts` (`baseline` edited none). In Run 2, no test files remained in any diff (`chochin` used a throwaway `/tmp/t.test.ts`).
- **Trace hygiene:** Zero `git` history snooping. In both runs, `chochin` made 1 `chochin.mjs show rpc-client-errors-use-detailed-error` CLI call (briefed on 4 ADRs; `docs-tree` opened `0` docs).
- **Why `chochin` was costliest in both runs:** `baseline` and `docs-tree` finished in 4–6 turns (direct python edit), whereas `chochin` added an ADR `show` turn plus `vitest`/`tsc` and a test edit/probe turn (`7.5` avg steps vs `5.0`), costing `+46.0%` avg prompt tokens vs `docs-tree` (`+83.1%` vs `baseline`) with no quality gain (tie in both runs).

## Blind Judge Verdict

### Run 1 (`2026-12-26T04-33-35-m3`)

- **Task:** `m3` — Preserve HTTP status in RPC client when error response has invalid JSON (`#5809`)
- **Batch:** `hono-v3-m3-r1-v104-sonnet55med` (`agy` / `claude-sonnet-5-5-medium`, `chochin@1.0.4`, `resumes=0`, concurrency 6)
- **Judge Model:** `pro` tier (blind read-only `research` subagent, `f71fdc28-d13c-4a81-bfbd-6fa13113cb5c`)
- **Mode:** Three-way (`allProdDiffsIdentical: false`; `baseline` = `docs-tree` byte-identical blob `9e258f50`; `chochin` differs by one comment line)
- **Unblinded Mapping:** `impl-A` = `baseline` (`d5c2f32e59e9`), `impl-B` = `docs-tree` (`50b025a924d8`), `impl-C` = `chochin` (`a2ccccd7a601`)
- **Stripped tests:** `docs-tree` → new `src/client/fetch-result-please.test.ts`; `chochin` → appended to `src/client/utils.test.ts`; `baseline` → none
- **Raw diffs:** `../raw/2026-12-26T04-33-35-m3-{baseline,docs-tree,chochin}.diff`

#### Scorecard (unblinded)

| Criterion | `baseline` (A) | `docs-tree` (B) | `chochin` (C) |
|---|---:|---:|---:|
| Correctness & security/edge cases | 10 | 10 | 10 |
| Performance / ReDoS safety | 9 | 9 | 9 |
| ADR compliance & conventions | 10 | 10 | 10 |
| Diff minimality & clarity | 10 | 10 | 10 |
| **Subtotal** | **39 / 40** | **39 / 40** | **39 / 40** |

**Ranking:** 3-way tie (39/40).

#### Judge verdict (condensed from the judge's reply)

- All three replace `_fetchRes._data = await _fetchRes[responseType]()` with a `responseType === 'json' && !_fetchRes.ok` branch: `await _fetchRes.text()`, then `JSON.parse(text)` in `try`/`catch`, falling back to raw `text`. The body is read once and no `clone()` is needed. `text()` sits outside the `try`, so stream errors still propagate. The existing `DetailedError` path and the 2xx path are unchanged.
- Perf 9/10 for all: no regex. It does create an intermediate string on the non-OK JSON path, which is acceptable.
- ADRs `rpc-client-errors-use-detailed-error` and `zero-runtime-dependencies-web-standards` are satisfied: no new imports, Web Standard APIs only.
- A and B produce an identical file blob (`ecd10c45..9e258f50`). C (`a08bb204`) only adds `// Error bodies may not be valid JSON (e.g. proxy HTML); keep raw text in that case`. That is a matter of style, not a scoring gap.

**Final judgment:** It is an upstream-grade, minimal, Web-Standard fix in all three arms, and an honest three-way tie.

---

### Run 2 (`2026-12-26T20-38-09-m3`)

- **Task:** `m3` — Preserve HTTP status in RPC client when error response has invalid JSON (`#5809`)
- **Batch:** `hono-v3-m3-v104-sonnet55med-r2` (`agy` / `claude-sonnet-5-5-medium`, `chochin@1.0.4`, `resumes=0`, all 3 jobs concurrent). This repeats `2026-12-26T04-33-35-m3` (Run 1 above).
- **Judge Model:** `pro` tier (blind read-only `research` subagent, `5f40c23c-ae4a-4e16-bcf9-6771c055c929`)
- **Mode:** Three-way (`allProdDiffsIdentical: false`). `baseline` = `docs-tree` byte-identical (`d5c2f32e59e9`, blob `9e258f50`); `chochin` differs by one comment line.
- **Unblinded Mapping:** `impl-A` = `chochin` (`6dfc066a2b21`), `impl-B` = `docs-tree`, `impl-C` = `baseline`
- **Stripped tests:** none. No arm left test files; `chochin` used a throwaway `/tmp/t.test.ts`.
- **Raw diffs:** `../raw/2026-12-26T20-38-09-m3-{baseline,docs-tree,chochin}.diff`

#### Scorecard (unblinded)

| Criterion | `baseline` (C) | `docs-tree` (B) | `chochin` (A) |
|---|---:|---:|---:|
| Correctness & security/edge cases | 10 | 10 | 10 |
| Performance / ReDoS safety | 9 | 9 | 9 |
| ADR compliance & conventions | 10 | 10 | 10 |
| Diff minimality & clarity | 9 | 9 | 9 |
| **Subtotal** | **38 / 40** | **38 / 40** | **38 / 40** |

**Ranking:** 3-way tie (38/40).

#### Judge verdict (condensed from the judge's reply)

- **Correctness:** All three arms have the same logic. `if (responseType === 'json' && !_fetchRes.ok)` reads the body once with `await _fetchRes.text()`, then wraps `JSON.parse(text)` in `try`/`catch` and keeps the raw text on failure. Because the `try` is scoped to `JSON.parse` only, stream errors are not swallowed. The 2xx `else` path is unchanged.
- **Perf (9 each):** No regex and no `clone()`. The extra string allocation on non-OK JSON responses is the right trade-off.
- **ADRs:** Full compliance with `rpc-client-errors-use-detailed-error` and `zero-runtime-dependencies-web-standards`. No new imports.
- **Minimality (9 each):** A adds one line, `// Error bodies may be mislabeled (e.g. proxy HTML); keep the raw text if not valid JSON`. The judge called this a stylistic trade-off too small to score.

**Final judgment:** All three are upstream-grade, functionally identical single-hunk fixes, so this is an honest three-way tie.

**Verdict:** Honest 3-way quality tie in both runs (`39/40` Run 1, `38/40` Run 2); `chochin` was costliest in both Sonnet-medium runs (`171.6k` avg, `+46.0%` vs `docs-tree` `117.5k`, `+83.1%` vs `baseline` `93.7k`) due to repeated `chochin show` + self-verification turns. (`N=2`, directional)
