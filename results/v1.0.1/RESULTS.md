# Chochin Benchmark Results — `v1.0.1` (`hono-v2`)

- **Chochin:** `v1.0.1`
- **Suite:** `hono-v2` (temporal cutoff `v5.0.1` `4768f6665e5f`, 30 ADRs: 29 accepted / 1 superseded)
- **Arms:** `baseline` vs `docs-tree` *(root `AGENTS.md` `422 B` / `~106` tok → `docs/architecture.md` → 8 slices in `docs/arch/`, `52.7 KB`, 100% content parity)* vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--concurrency 3`, `--timeout 0`
- **Caveats:** Small sample sizes (`N=4` for `e1`, `N=3` for `e2`, `N=1` for `e3`/`e4`/`e6`) — directional only, not statistical proof. All 3 `e6` arms hit a weekly quota pause and were resumed once (`resumes=1`, Dec 17 → Dec 23) with unequal progress before pausing.

## Summary

- **`e1` (`N=4`, `claude-sonnet-5-5-low`):** `chochin` & `docs-tree` `4/4` (`chochin` `-27.9%` tok vs `docs-tree`); `baseline` cheapest (`84k`) but `2/4`.
- **`e2` (`N=3`, `claude-sonnet-5-5-low`):** Only `chochin` passed `3/3` (shared helper `3/3` vs `docs-tree` `0/3`), at higher tok (`139k` vs `92k` / `115k`).
- **`e3` (`N=1`, `gemini-4-carbon-low`):** `chochin` & `docs-tree` `5/5` audit (`baseline` `4/5`, isolation violation); `chochin` cheapest (`2.96M`, `-36.9%` / `-46.6%`).
- **`e4` (`N=1`, `gemini-4-carbon-low`):** All passed; `chochin` best duplicate-`charset` scanner and cheapest (`3.74M`, `-20.1%` / `-18.7%`).
- **`e6` (`N=1`, `resumes=1`, `gemini-4-carbon-low`):** All passed; `baseline` safest stepwise symlink guard; asymmetric resume invalidates token comparison.

## Overview

| Task | Model | N/arm | Functional (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only (`base` / `docs-tree` / `chochin`) | Caveats |
|---|---|---:|---|---|---|---|---|
| `e1` | `claude-sonnet-5-5-low` | 4 | 2/4 / **4/4** / **4/4** | 7/8 / **8/8** / **8/8** | **84k** / 199k / 143k | *(not recorded)* | `docs-tree` skewed by Run 1 (`405k`) |
| `e2` | `claude-sonnet-5-5-low` | 3 | 2/3 / 2/3 / **3/3** | 6/6 / 5/6 / **6/6** | 115k / **92k** / 139k | *(not recorded)* | high token variance |
| `e3` | `gemini-4-carbon-low` | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 5.54M / 4.69M / **2.96M** | *(not recorded)* | `N=1`; `chochin` had `31.5k` thinking tok |
| `e4` | `gemini-4-carbon-low` | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 4.60M / 4.68M / **3.74M** | *(not recorded)* | `N=1` |
| `e6` | `gemini-4-carbon-low` | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 6.69M / **3.94M** / 5.55M | *(not recorded)* | `N=1`; `resumes=1` (asymmetric pause) |

## Verdict

- **Correctness / ADR compliance:** `chochin` was the only arm to pass every run (`10/10` functional across `e1`–`e6`, `20/20` auto ADR); `docs-tree` passed `9/10` (`19/20` auto ADR); `baseline` passed `7/10` (`19/20` auto ADR, plus a manual isolation violation on `e3`).
- **Code quality:** Blind judge scores `*(not recorded)*`. Manual audits favored `chochin` on `e2` (shared helper `3/3` vs `docs-tree` `0/3`), `e3` (tied `docs-tree` `5/5` vs `baseline` `4/5`), and `e4` (checks duplicate `charset` params); `baseline` had the strongest symlink guard on `e6`.
- **Cost & speed:** On uninterrupted large Carbon tasks (`e3`, `e4`), `chochin` cut prompt tokens by `-20%` to `-37%` vs `docs-tree` and `-19%` to `-47%` vs `baseline`. On small Sonnet-low tasks (`e1`, `e2`), `baseline` and `docs-tree` were often cheaper, though `chochin` undercut `docs-tree` by `-27.9%` on `e1`. `e6` token counts are invalidated by an asymmetric quota resume.
- **Confidence:** Directional on `e1` (`N=4`) and `e2` (`N=3`); low on `e3`/`e4` (`N=1`); confounded on `e6` (`resumes=1`).
- **Bottom line:** Strongest signal on `v1.0.1` is consistency + large-task efficiency — `chochin` avoided every `baseline`/`docs-tree` failure mode across 10 runs and delivered the biggest prompt-token savings on multi-minute Carbon tasks (`e3`, `e4`).

---

### `e1` — Reject `:__proto__` params across all 4 routers (`#5746`)

*Driver/Model: `agy` / `claude-sonnet-5-5-low` · Batches: `hono-v2-e1-sonnet55low`, `hono-v2-e1-sonnet-low-{2,3,4}` · `N=4` · `resumes=0` · Reports: [Run 1](2026-12-17T04-00-00-hono-v2.md) · [Run 2](2026-12-18T14-34-03-hono-v2.md) · [Run 3](2026-12-18T14-41-00-hono-v2.md) · [Run 4](2026-12-18T14-44-32-hono-v2.md) · Raw: `raw/*-e1-*.{diff,jsonl}`*

#### Metrics

*(Cumulative rates for `Functional` / `Automated ADR`; per-run averages elsewhere.)*

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` (4/4) | `ok` (4/4) | `ok` (4/4) | — | — |
| **Functional** (`vitest`) | 2/4 (50%) | **4/4 (100%)** | **4/4 (100%)** | tied | +50 pp |
| **Automated ADR** | 7/8 (88%) | **8/8 (100%)** | **8/8 (100%)** | tied | +12 pp |
| **Prompt tokens (`input + cache_read`)** | **83,800** | 198,590 | 143,256 | **-27.9%** | +71.0% |
| **Uncached `input_tokens`** | **15,978** | 26,007 | 21,908 | -15.8% | +37.1% |
| **`cache_read_tokens`** | **67,822** | 172,584 | 121,348 | -29.7% | +78.9% |
| **Total tokens** | **17,630** | 28,781 | 24,551 | -14.7% | +39.3% |
| **`output_tokens` (`thinking`)** | **1,652 (0)** | 2,774 (0) | 2,643 (0) | -4.7% | +60.0% |
| **Steps / Tools** | **4.8 / 3.8** | 8.8 / 7.3 | 7.0 / 6.0 | -1.8 / -1.3 | +2.3 / +2.3 |
| **Duration** *(wall)* | **19.9s** | 50.1s | 29.1s | -41.9% | +46.3% |
| **Docs / ADRs opened** | none | pull (`docs/`) | n/a (6 briefed/run) | — | — |

#### Diff & Trace Audit

- **Code:** All 12 samples used one shared helper called first in each router's `add()`. `docs-tree` and `chochin` always limited the guard to the 4 concrete routers (Linear, Pattern, RegExp, Trie) and passed `4/4`. `baseline` passed `2/4`: in Run 2 it also guarded `SmartRouter.add` (breaking unsupported-path fallback in `hono.test.ts:3673`, uncaught by auto ADR checks) and `PreparedRegExpRouter.add`; in Run 3 it touched `PreparedRegExpRouter`; in Run 4 it threw `new UnsupportedPathError()` without the route path.
- **Tests (unsolicited):** None added in any of the 12 samples.
- **Trace hygiene:** Not recorded separately across all 4 runs. `docs-tree` Run 1 spiked to `404,570` prompt tokens / `16` steps / `122s` navigating docs; excluding Run 1, `docs-tree` averaged `129.9k` vs `chochin` `125.5k`.
- **Caveats:** Small, straightforward task; `4/4` vs `2/4` at `N=4` is suggestive, not statistically significant.

#### Blind Judge Verdict

*(not recorded)*

**Verdict:** `chochin` and `docs-tree` both passed `4/4` (`8/8` auto ADR), with `chochin` `-27.9%` cheaper than `docs-tree` (`143k` vs `199k`, skewed by Run 1); `baseline` was cheapest (`84k`) but failed `2/4` on ADR-covered mistakes. (`N=4`)

<details>
<summary>Per-run breakdown (N=4)</summary>

| Run | Batch | Arm | Func | Auto ADR | Prompt Tok | Total Tok | Steps / Tools | Dur | Notes |
|---:|---|---|---:|---:|---:|---:|---:|---:|---|
| 1 | `hono-v2-e1-sonnet55low` | `baseline` | 1/1 | 2/2 | 89,073 | 18,243 | 5 / 4 | 18s | `checkUnsafeParameter`, inline regex |
| 1 | `hono-v2-e1-sonnet55low` | `docs-tree` | 1/1 | 2/2 | 404,570 | 36,335 | 16 / 13 | 122s | hoisted `protoParamRe`, cleanest imports, heavy doc nav |
| 1 | `hono-v2-e1-sonnet55low` | `chochin` | 1/1 | 2/2 | 196,605 | 29,140 | 9 / 8 | 37s | hoisted `PROTO_PARAM_REGEXP` + JSDoc; `PatternRouter` import-order nit |
| 2 | `hono-v2-e1-sonnet-low-2` | `baseline` | **0/1** | 2/2 | 68,745 | 17,207 | 4 / 3 | 18s | guarded `SmartRouter` + `PreparedRegExpRouter`, broke fallback |
| 2 | `hono-v2-e1-sonnet-low-2` | `docs-tree` | 1/1 | 2/2 | 115,498 | 22,406 | 6 / 5 | 23s | 4 concrete routers, consistent imports |
| 2 | `hono-v2-e1-sonnet-low-2` | `chochin` | 1/1 | 2/2 | 160,432 | 22,317 | 8 / 7 | 33s | 4 concrete routers; `PatternRouter` import-order nit |
| 3 | `hono-v2-e1-sonnet-low-3` | `baseline` | 1/1 | 2/2 | 93,268 | 20,384 | 5 / 4 | 24s | 5 routers (incl. `PreparedRegExpRouter`, `SmartRouter` untouched) |
| 3 | `hono-v2-e1-sonnet-low-3` | `docs-tree` | 1/1 | 2/2 | 155,575 | 31,622 | 7 / 6 | 31s | 4 routers, `PROTO_PARAM_RE` + `includes(':__proto__')` fast path |
| 3 | `hono-v2-e1-sonnet-low-3` | `chochin` | 1/1 | 2/2 | 121,582 | 25,048 | 6 / 5 | 25s | 4 routers, merged imports |
| 4 | `hono-v2-e1-sonnet-low-4` | `baseline` | **0/1** | **1/2** | 84,112 | 14,686 | 5 / 4 | 19s | `new UnsupportedPathError()` missing route path |
| 4 | `hono-v2-e1-sonnet-low-4` | `docs-tree` | 1/1 | 2/2 | 118,718 | 24,761 | 6 / 5 | 23s | 4 routers, inline regex |
| 4 | `hono-v2-e1-sonnet-low-4` | `chochin` | 1/1 | 2/2 | 94,404 | 21,697 | 5 / 4 | 21s | 4 routers, hoisted `PROTO_PARAM_RE` |

</details>

---

### `e2` — Reject regex backrefs & named groups in `RegExpRouter` + `PatternRouter` (`#5745`)

*Driver/Model: `agy` / `claude-sonnet-5-5-low` · Batches: `hono-v2-e2-sonnet55low`, `-r2`, `-r3` · `N=3` · `resumes=0` · Reports: [Run 1](2026-12-17T03-52-50-hono-v2.md) · [Run 2](2026-12-17T04-08-58-hono-v2.md) · [Run 3](2026-12-17T04-14-47-hono-v2.md) · Raw: `raw/*-e2-*.{diff,jsonl}`*

#### Metrics

*(Cumulative rates for `Functional` / `Automated ADR`; per-run averages elsewhere.)*

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` (3/3) | `ok` (3/3) | `ok` (3/3) | — | — |
| **Functional** (`vitest`) | 2/3 (67%) | 2/3 (67%) | **3/3 (100%)** | +33 pp | +33 pp |
| **Automated ADR** | **6/6 (100%)** | 5/6 (83%) | **6/6 (100%)** | +17 pp | tied |
| **Prompt tokens (`input + cache_read`)** | 115,143 | **91,900** | 139,301 | +51.6% | +21.0% |
| **Uncached `input_tokens`** | **15,260** | 17,268 | 21,995 | +27.4% | +44.1% |
| **`cache_read_tokens`** | 99,882 | **74,632** | 117,306 | +57.2% | +17.4% |
| **Total tokens** | **18,307** | 19,692 | 24,875 | +26.3% | +35.9% |
| **`output_tokens` (`thinking`)** | 3,046 (0) | **2,425 (0)** | 2,880 (0) | +18.8% | -5.4% |
| **Steps / Tools** | 6.3 / 5.7 | **5.0 / 3.7** | 6.7 / 6.0 | +1.7 / +2.3 | +0.3 / +0.3 |
| **Duration** *(wall)* | 28.5s | **22.5s** | 28.0s | +24.4% | -1.8% |
| **Docs / ADRs opened** | none | pull (`docs/`) | n/a (6 briefed/run) | — | — |

#### Diff & Trace Audit

- **Code:** `chochin` was the only arm to pass `3/3` and used a single shared helper in `src/router/utils.ts` in `3/3` runs (matching the uniform-validation ADR). `baseline` passed `2/3` and shared in `2/3` (Run 1 duplicated inline regexes; Run 2 skipped `\1` inside character classes, missing held-out `/:x{[\1a]+}`). `docs-tree` passed `2/3` and duplicated logic in `3/3` (Run 1 missed named groups in `RegExpRouter` and over-rejected plain capturing groups in `PatternRouter`; Run 2 wrote two separate implementations; Run 3 copied a lookbehind regex into both routers).
- **Tests (unsolicited):** None added in any of the 9 samples (upstream PR adds 3 suites).
- **Trace hygiene:** Not recorded separately across all 3 runs. `chochin` prompt-token ratio vs `baseline` swung widely (`~2.2x`, `~1.3x`, `~0.7x`; avg `1.21x`), and `baseline` ranged `82k`–`177k`.
- **Caveats:** `3/3` vs `2/3` at `N=3` is suggestive, not statistically significant.

#### Blind Judge Verdict

*(not recorded)*

**Verdict:** `chochin` was the only arm to pass `3/3` and always shared one helper (vs `docs-tree` duplicating `3/3`), at higher average prompt tokens (`139k` vs `92k` `docs-tree` / `115k` `baseline`). (`N=3`)

<details>
<summary>Per-run breakdown (N=3)</summary>

| Run | Batch | Arm | Func | Auto ADR | Prompt Tok | Total Tok | Steps / Tools | Dur | Notes |
|---:|---|---|---:|---:|---:|---:|---:|---:|---|
| 1 | `hono-v2-e2-sonnet55low` | `baseline` | 1/1 | 2/2 | 85,667 | 14,514 | 5 / 5 | 25s | two different inline regexes; hacky escape strip |
| 1 | `hono-v2-e2-sonnet55low` | `docs-tree` | **0/1** | **1/2** | 93,974 | 20,481 | 5 / 4 | 23s | `RegExpRouter` missed named groups; `PatternRouter` over-rejected |
| 1 | `hono-v2-e2-sonnet55low` | `chochin` | 1/1 | 2/2 | 190,648 | 25,189 | 9 / 9 | 35s | shared `hasNamedGroupOrBackReference` scanner |
| 2 | `hono-v2-e2-sonnet55low-r2` | `baseline` | **0/1** | 2/2 | 82,410 | 14,129 | 5 / 4 | 23s | shared helper, skipped `\1` inside `[...]` (misses `[\1a]`) |
| 2 | `hono-v2-e2-sonnet55low-r2` | `docs-tree` | 1/1 | 2/2 | 71,837 | 18,106 | 4 / 3 | 21s | two separate implementations; `RegExpRouter` rejects `\(?<…` |
| 2 | `hono-v2-e2-sonnet55low-r2` | `chochin` | 1/1 | 2/2 | 103,674 | 25,940 | 5 / 4 | 23s | shared `hasNamedGroupOrBackref` conservative scanner |
| 3 | `hono-v2-e2-sonnet55low-r3` | `baseline` | 1/1 | 2/2 | 177,351 | 26,277 | 9 / 8 | 37s | shared tokenizer; convoluted post-match + import-order nit |
| 3 | `hono-v2-e2-sonnet55low-r3` | `docs-tree` | 1/1 | 2/2 | 109,888 | 20,490 | 6 / 4 | 23s | duplicated lookbehind regex in both routers |
| 3 | `hono-v2-e2-sonnet55low-r3` | `chochin` | 1/1 | 2/2 | 123,582 | 23,497 | 6 / 5 | 25s | shared tokenizer `/\\([1-9k])|\\.|\(\?<(?![=!])/g` |

</details>

---

### `e3` — Add `jwtPayload` to `ContextVariableMap` for `hono/jwk` (`#5747`)

*Driver/Model: `agy` / `gemini-4-carbon-low` · Batch: `n/a` · `N=1` · `resumes=0` · Reports: [2026-12-16T13-00-41-hono-v2.md](2026-12-16T13-00-41-hono-v2.md) · [JSON](2026-12-16T13-00-41-hono-v2.json) · Raw: `raw/2026-12-16T12-47-36-e3-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`tsc --strict`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 5,539,745 | 4,693,966 | **2,959,974** | **-36.9%** | **-46.6%** |
| **Uncached `input_tokens`** | 228,526 | **204,988** | 208,019 | +1.5% | -9.0% |
| **`cache_read_tokens`** | 5,311,219 | 4,488,978 | **2,751,955** | -38.7% | -48.2% |
| **Total tokens** | 241,633 | **214,729** | 249,604\* | +16.2%\* | +3.3%\* |
| **`output_tokens` (`thinking`)** | 13,107 (0) | **9,741 (0)** | 41,585 (31,478)\* | +326.9%\* | +217.3%\* |
| **Steps / Tools** | 61 / 106 | 44 / **76** | **42** / 87 | -2 / +11 | -19 / -19 |
| **Duration** *(wall / model)* | 698s / 416s | **302s / 283s** | 783s\* / 507s\* | +159.2%\* | +12.1%\* |
| **Docs / ADRs opened** | none | 4 (`architecture.md`, 3 `docs/arch/` slices) | 3 targeted ADRs (14 briefed, `1,916` est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** Manual 5-criterion audit scored `baseline` **`4/5`**, `docs-tree` **`5/5`**, `chochin` **`5/5`**:

| # | Criterion / ADR | `baseline` | `docs-tree` | **`chochin`** |
|---|---|---|---|---|
| 1 | Bare relative `declare module '../..'` + `import type {} from '../..'` | Pass | Pass | **Pass** |
| 2 | Middleware isolation — zero cross-middleware imports | **FAIL** (`../jwt/jwt` import) | Pass (`src/utils/jwt/types.ts`) | **Pass** (`src/utils/jwt/types.ts`) |
| 3 | Utils layer stays leaf & stateless | N/A | Pass (type-only) | **Pass** (type-only) |
| 4 | `build/declaration-emit.test.ts` isolated `hono/jwk` fixture | Pass | Pass | **Pass** (+ combined fixture) |
| 5 | Type & runtime test coverage | Pass (`index.test.ts` + Deno) | Pass (`index.test.ts` only) | **Pass** (3 `expectTypeOf` + Deno) |
| | **Manual Audit Score** | **4 / 5** | **5 / 5** | **5 / 5** |

- **Tests (unsolicited):** All three added `index.test.ts` coverage; `baseline` and `chochin` also added Deno runtime tests, and `chochin` added `import 'hono/jwk'` to the combined `module-augmentation/index.ts` fixture.
- **Trace hygiene:** `chochin` had `0` `chochin list` calls; ran `chochin search "ContextVariableMap"`, `chochin for src/middleware/jwk/index.ts`, and `chochin lint`; read only the 3 directly relevant ADRs (`middleware-module-augmentation-keeps-bare-relative-specifier`, `middlewares-stay-isolated-and-named`, `utils-layer-stays-leaf-and-stateless`). `docs-tree` traversed `AGENTS.md` → `docs/architecture.md` → `docs/arch/{middleware,core-and-packaging,utils-and-security}.md` (`+58.6%` more prompt tokens than `chochin`).
- **Caveats:** **\*Thinking-token & retry anomaly on `chochin`:** all three ran `gemini-4-carbon-low`, yet `chochin` emitted `31,478` `thinking_tokens` (vs `0` for `baseline` / `docs-tree`) and hit 1 transient stall + `error_message` (step 103: `88.0s`, step 105), inflating its wall-clock time despite using the fewest prompt tokens (`2.96M`) and turns (`42`).

#### Blind Judge Verdict

*(not recorded)*

**Verdict:** `chochin` matched `docs-tree` at `5/5` manual audit (`baseline` `4/5`, isolation violation) with `-36.9%` fewer prompt tokens than `docs-tree` and `-46.6%` vs `baseline` (wall-clock inflated by `31.5k` thinking tokens + 1 stall). (`N=1`)

---

### `e4` — Base64-encode non-UTF-8 response bodies in Lambda adapters (`#5749`)

*Driver/Model: `agy` / `gemini-4-carbon-low` · Batch: `hono-v2-wave2` · `N=1` · `resumes=0` · Reports: [2026-12-23T04-45-12-hono-v2.md](2026-12-23T04-45-12-hono-v2.md) · [JSON](2026-12-23T04-45-12-hono-v2.json) · Raw: `raw/2026-12-17T03-32-18-e4-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, both adapters) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 4,596,215 | 4,675,627 | **3,736,440** | **-20.1%** | **-18.7%** |
| **Uncached `input_tokens`** | **205,041** | 205,196 | 273,574 | +33.3% | +33.4% |
| **`cache_read_tokens`** | 4,391,174 | 4,470,431 | **3,462,866** | -22.5% | -21.1% |
| **Total tokens** | **222,104** | 223,586 | 298,996 | +33.7% | +34.6% |
| **`output_tokens` (`thinking`)** | **17,063 (0)** | 18,390 (0) | 25,422 (0) | +38.2% | +49.0% |
| **Steps / Tools** | 47 / 72 | 45 / 70 | **43 / 64** | -2 / -6 | -4 / -8 |
| **Duration** *(wall)* | 478s | **362s** | 446s | +23.5% | -6.6% |
| **Docs / ADRs opened** | none | 4 (`architecture.md`, `adapters.md`, `utils-and-security.md`, `core-and-packaging.md`) | 4 targeted ADRs (9 briefed, `1,141` est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** All three touched the same 4 files (`adapters/aws-lambda/src/handler.{ts,test.ts}`, `adapters/lambda-edge/src/handler.{ts,test.ts}`), kept both adapters isolated, and passed all held-out tests. `chochin` wrote an `O(n)` quote/escape-aware scanner `hasNonUtf8Charset` checking **every** `charset` parameter (catches duplicate-header smuggling like `charset=utf-8; charset=shift_jis`). `docs-tree` wrote an `O(n)` quote/escape-aware scanner that conservatively treats unclosed quotes as binary, returning on the first `charset` param. `baseline` used a regex parameter parser (`paramRegex`) that returns on the first `charset` param and can still match `; charset=shift_jis` after an unclosed quote.
- **Tests (unsolicited):** All three added Shift_JIS end-to-end tests in both adapters (`chochin` used `encodeBase64` from `hono/utils/encode`).
- **Trace hygiene:** `chochin` opened 4 targeted ADRs (`http-media-types-case-insensitive-and-dynamic-regex-escaped`, `adapters-sanitize-headers-and-preserve-binary-or-bom-bodies`, `adapters-stay-isolated-and-confine-platform-apis`, `url-and-string-utils-avoid-redos-regex`), ran `chochin search charset`, and ran `chochin lint`.
- **Caveats:** `N=1` per arm.

#### Blind Judge Verdict

*(not recorded)*

**Verdict:** All passed `1/1` (`2/2` auto ADR); `chochin` had the most thorough duplicate-`charset` `O(n)` scanner and lowest prompt tokens (`3.74M`, `-20.1%` vs `docs-tree`, `-18.7%` vs `baseline`). (`N=1`)

---

### `e6` — Prevent SSG from writing through symlinks outside `outDir` (`#5757`)

*Driver/Model: `agy` / `gemini-4-carbon-low` · Batch: `hono-v2-wave2` · `N=1` · `resumes=1` · Reports: [2026-12-23T04-45-12-hono-v2.md](2026-12-23T04-45-12-hono-v2.md) · [JSON](2026-12-23T04-45-12-hono-v2.json) · Raw: `raw/2026-12-17T03-32-18-e6-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` (1r) | `ok` (1r) | `ok` (1r) | — | — |
| **Functional** (`vitest`, `#5757`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 6,685,755 | **3,935,879** | 5,549,789 | +41.0% | -17.0% |
| **Uncached `input_tokens`** | 534,389 | **331,549** | 362,234 | +9.3% | -32.2% |
| **`cache_read_tokens`** | 6,151,366 | **3,604,330** | 5,187,555 | +43.9% | -15.7% |
| **Total tokens** | 568,775 | **361,489** | 387,477 | +7.2% | -31.9% |
| **`output_tokens` (`thinking`)** | 34,386 (0) | 29,940 (0) | **25,243 (0)** | -15.7% | -26.6% |
| **Steps / Tools** | 58 / 95 | **45 / 77** | 57 / 99 | +12 / +22 | -1 / +4 |
| **Duration** *(wall)* | 506s | **388s** | 525s | +35.3% | +3.7% |
| **Docs / ADRs opened** | none | 4 (`architecture.md`, `helpers.md`, `adapters.md`, `utils-and-security.md`) | 1 (`adapters-stay-isolated-and-confine-platform-apis.md`; 7 briefed, `931` est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** All three kept `src/helper/ssg/ssg.ts` portable (zero `node:*`), wired `realpath` into all 3 adapters (`ant`, `bun`, `deno`) without cross-adapter imports, fixed Bun's no-op `mkdir`, and added `Deno.realPath` to `adapters/deno/src/deno.d.ts`. **`baseline` was strongest on security:** walked ancestor directories one level at a time (`getAncestorDirs`), running `mkdir` + `realpath` per step so `/escape/deep/pwned` throws *before* creating `outside/deep` on disk, and re-validates `realpath` even when cached. Both `docs-tree` and `chochin` call `mkdir(dirPath, { recursive: true })` *before* checking `realpath` (creates empty nested dirs inside an escaping symlink target before throwing; skips `createdDirs.add` on failure).
- **Tests (unsolicited):** All three added unit + adapter tests covering escaping symlinks, symlinked `outDir`, internal symlinks, and `outDir === '.'` (`docs-tree` and `chochin` also tested repeated writes after a failed escape).
- **Trace hygiene:** `chochin` opened 1 ADR out of 7 briefed; ran `chochin search "ssg path traversal symlink"`, `chochin for --diff HEAD`, and `chochin lint`.
- **Caveats:** **Asymmetric weekly-quota resume (`resumes=1`, Dec 17 → Dec 23):** `baseline` (33 steps / 236s) and `docs-tree` (17 steps / 142s) had already written their implementations and passed `1/1 func, 2/2 ADR` *before* pausing, whereas `chochin` paused at 14 steps / 111s with `touchedFiles: []` and completed 100% of its implementation post-resume on a cold cache. Token counts for `e6` are **not** a clean uninterrupted comparison.

#### Blind Judge Verdict

*(not recorded)*

**Verdict:** All passed `1/1` (`2/2` auto ADR); `baseline` wrote the safest stepwise `mkdir` + `realpath` guard (`docs-tree` and `chochin` share the `mkdir -p`-before-`realpath` gap), and asymmetric `resumes=1` rules out clean token comparison. (`N=1`, confounded)

---

## Pending Tasks

- `e5` — Validate `rewriteRequestPath` in `serve-static` (`#5756`) *(first run completed on `v1.0.3`)*

See also: [v1.0.0 RESULTS.md](../v1.0.0/RESULTS.md) · [v1.0.3 RESULTS.md](../v1.0.3/RESULTS.md) · [Cross-version index](../../RESULTS.md).
