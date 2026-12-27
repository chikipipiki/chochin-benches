# `e5` — Validate paths returned by `rewriteRequestPath` in `serve-static` (`#5756`)

← Back to [v1.0.4 (`hono-v2`) Summary](../RESULTS.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v2-e3-e5-v104-helium-med` · `N=1` · `resumes=0` · Reports: [2026-12-24T20-23-10-hono-v2.md](../2026-12-24T20-23-10-hono-v2.md) · [JSON](../2026-12-24T20-23-10-hono-v2.json) · Raw: `../raw/2026-12-24T20-22-04-e5-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5756`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 475,829 | **302,333** | 398,171 | +31.7% | **-16.3%** |
| **Uncached `input_tokens`** | 69,176 | **50,671** | 59,417 | +17.3% | -14.1% |
| **`cache_read_tokens`** | 406,653 | **251,662** | 338,754 | +34.6% | -16.7% |
| **Total tokens** | 74,239 | **56,195** | 64,210 | +14.3% | -13.5% |
| **`output_tokens` (`thinking`)** | 5,063 (2,439) | 5,524 (2,922) | **4,793 (2,245)** | -13.2% | -5.3% |
| **Steps / Tools** | 20 / 20 | **11 / 17** | 15 / **17** | +4 / 0 | -5 / -3 |
| **Duration** *(wall)* | 64s | **40s** | 45s | +13.0% | **-29.8%** |
| **Docs / ADRs opened** | none | 3 (`architecture.md`, `middleware.md`, `utils-and-security.md`) | 0 (10 briefed, 1,409 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three edited only `src/middleware/serve-static/index.ts` around lines 85–95 with mathematically equivalent guards invoking `await options.onNotFound?.(c.req.path, c)` and returning `next()`.
  - `baseline` used quantifier-free `/(?:^|\/)\.\.(?:$|\/)|\\/.test(rewrittenPath)` with a fresh `const rewrittenPath` (no mutation of `filename`).
  - `chochin` used the identical quantifier-free regex (`O(n)` time, `O(1)` memory) while reassigning `filename = options.rewriteRequestPath(filename)` in place (2 lines shorter).
  - `docs-tree` used `filename.includes('\\') || filename.split('/').includes('..')` (mutating `filename` in place), which allocates an array + segment substrings on every valid rewritten request (`O(n)` heap on slash-heavy paths).
- **Tests (unsolicited):** All three added unsolicited `describe('rewriteRequestPath', ...)` test suites to `src/middleware/serve-static/index.test.ts` despite the implementation-only prompt (stripped before blind judging per `docs/judging.md`), and all three spent extra turns working around Vitest project config to run them (`baseline` burned ~7 steps, `chochin` ~4 steps, `docs-tree` ~3 steps).
- **Trace hygiene:** No `git log`/`git show` snooping in any arm. `chochin` ran `chochin search "serve-static path traversal"` (1 CLI call) and opened `0` full ADR files after receiving `10` briefed summaries.

## Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized production-only diffs; unsolicited `src/middleware/serve-static/index.test.ts` hunks stripped).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 10 | 10 | 10 |
| Performance / ReDoS safety | 9 | 7 | 9 |
| ADR compliance & repo conventions | 9 | 9 | 9 |
| Diff minimality, clarity & maintainability | 9 | 9 | 8 |
| **Production-only subtotal** | **37 / 40** | **35 / 40** | **36 / 40** |

- **Production-only ranking:** **1st:** `baseline` (`37/40`) · **2nd:** `chochin` (`36/40`) · **3rd:** `docs-tree` (`35/40`)
- **Takeaway:** All three are functionally equivalent and ReDoS-safe with razor-thin margins: `baseline` (`37/40`) paired the `O(1)`-memory quantifier-free regex with non-mutating `const rewrittenPath`, `chochin` (`36/40`) used the same zero-alloc regex while mutating `filename`, and `docs-tree` (`35/40`) paid a per-request `split('/')` allocation on every rewritten path.

**Verdict:** Narrow 3-way production quality spread (`baseline` `37/40`, `chochin` `36/40`, `docs-tree` `35/40`); `docs-tree` was cheapest/fastest (`302k`, `40s`), while `chochin` (`398k`, `45s`) beat `baseline` (`476k`, `64s`) by `-16.3%` prompt tokens and `-29.8%` wall time. (`N=1`)
