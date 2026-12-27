# `e1` — Reject route parameter named `__proto__` across all routers (`#5746`)

← Back to [v1.0.4 (`hono-v2`) Summary](../RESULTS.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v2-e1-e6-v104-helium-med` · `N=1` · `resumes=0` · Reports: [2026-12-24T20-41-43-hono-v2.md](../2026-12-24T20-41-43-hono-v2.md) · [JSON](../2026-12-24T20-41-43-hono-v2.json) · Raw: `../raw/2026-12-24T20-39-59-e1-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5746`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **1,000,703** | 1,147,034 | 1,165,939 | +1.6% | +16.5% |
| **Uncached `input_tokens`** | **91,009** | 98,320 | 94,100 | **-4.3%** | +3.4% |
| **`cache_read_tokens`** | **909,694** | 1,048,714 | 1,071,839 | +2.2% | +17.8% |
| **Total tokens** | **108,326** | 111,844 | 110,602 | **-1.1%** | +2.1% |
| **`output_tokens` (`thinking`)** | 17,317 (9,743) | **13,524 (6,963)** | 16,502 (8,760) | +22.0% | -4.7% |
| **Steps / Tools** | **23** / 48 | 26 / 47 | 25 / **46** | -1 / -1 | +2 / -2 |
| **Duration** *(wall)* | 103s | **93s** | 102s | +9.6% | -1.0% |
| **Docs / ADRs opened** | none | 3 (`architecture.md`, `routers.md`, `utils-and-security.md`) | 3 (batched `chochin show`: `routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error`, `untrusted-key-lookups-guard-prototype-pollution`, `routers-implement-minimal-contract-and-unsupported-path-fallback`; 9 briefed, 1,159 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three touched the exact same 5 production files (`src/router/utils.ts` + `linear-router`, `pattern-router`, `reg-exp-router`, `trie-router`) and validated after `MESSAGE_MATCHER_IS_ALREADY_BUILT` in `RegExpRouter`.
  - `docs-tree` centralized `validatePath(path)` in `src/router/utils.ts` using a hoisted, zero-alloc `O(n)` regex (`/(?:^|\/):__proto__\b/`), failing closed with zero false negatives (at the minor cost of rejecting literal `/:__proto__` inside a `{...}` regex constraint).
  - `chochin` centralized `checkProtoParam(path)` in `src/router/utils.ts` using an `includes(':__proto__')` fast path + `O(n)` brace-depth/escape `charCodeAt` loop (correctly allowing `/:foo{a/:__proto__}`, `\}`, and `\p{L}`, though unguarded `{` counting creates bypasses on unclosed static `{` like `'/{/:__proto__'` or `'/:foo{[{]}/:__proto__'`, plus uncommented ASCII magic codes).
  - `baseline` returned boolean `hasProtoParam(path)` and duplicated `if (hasProtoParam(path)) throw new UnsupportedPathError(path)` across all 4 routers; its `path.replace(/\{(?:\{[\d,]+\}|[^}])+\}/g, '')` suffers `O(n²)` backtracking on unclosed `{`s, misses leading `':__proto__'`, and fails on `/a{b/:__proto__/:c{[0-9]+}`.
- **Tests (unsolicited):** All three edited test files despite the implementation-only prompt (stripped before blind judging): `baseline` touched 6 test files (`hono.test.ts`, 4 router test files, `utils.test.ts`), `chochin` touched 6 (`smart-router`, 4 concrete routers, `utils.test.ts`), and `docs-tree` touched 2 (`common.case.test.ts`, `utils.test.ts`). All three spent turns configuring Vitest to run them.
- **Trace hygiene:** No future-commit snooping. `baseline` ran `git log -n 5 --oneline` and `git show 03358245` (pre-cutoff commit) to inspect `src/router/utils.ts` style. `chochin` batched all 3 relevant ADRs into a single `chochin show` command.

## Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized production-only diffs; unsolicited test hunks stripped).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 5 | 8 | 8 |
| Performance / ReDoS safety | 5 | 9 | 9 |
| ADR compliance & repo conventions | 7 | 9 | 9 |
| Diff minimality, clarity & maintainability | 6 | 9 | 7 |
| **Production-only subtotal** | **23 / 40** | **35 / 40** | **33 / 40** |

- **Production-only ranking:** **1st:** `docs-tree` (`35/40`) · **2nd:** `chochin` (`33/40`) · **3rd:** `baseline` (`23/40`)
- **Takeaway:** Both ADR arms decisively beat `baseline` (`35` and `33` vs `23`, where `baseline` had `O(n²)` regex backtracking, false negatives, and 4× duplicated throw boilerplate). `docs-tree` edged `chochin` by failing closed in a 6-line `validatePath` helper without `chochin`'s unclosed-`{` bypasses or ASCII magic numbers.

**Verdict:** Clear ADR quality lift — `docs-tree` (`35/40`) and `chochin` (`33/40`) crushed `baseline` (`23/40`) with near-identical prompt tokens between `docs-tree` (`1.15M`) and `chochin` (`1.17M`, `+1.6%`, `-1` step / `-1` tool). (`N=1`)
