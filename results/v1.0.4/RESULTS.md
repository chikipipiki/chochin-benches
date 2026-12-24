# Chochin Benchmark Results — `v1.0.4` (`hono-v2`)

- **Chochin:** `v1.0.4` (global `agy` plugin and `node_modules/chochin` both aligned at `1.0.4`; `package.json` range `^1.0.3`)
- **Suite:** `hono-v2` (temporal cutoff `v5.0.1` `4768f6665e5f`, 30 ADRs: 29 accepted / 1 superseded)
- **Arms:** `baseline` vs `docs-tree` vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--concurrency 3`, `--timeout 0`
- **Caveats:** `N=1` per arm (directional only, not statistical proof). First live benchmark run on `v1.0.4` — hook delivery, neutralized first-write reminder wording, guidance deduplication, shell-write checks, `Stop` lint, and fixed `lib/workspace.ts` telemetry (`7` exact ADR slugs) all verified clean in the raw `agy` transcript and `CHOCHIN_STATE_DIR` state.

## Summary

- **`e1` (`N=1`, `gemini-helium-medium`):** Clear ADR lift on production quality — `docs-tree` (`35/40`) and `chochin` (`33/40`) both centralized validation in `src/router/utils.ts` with `O(n)` performance, crushing `baseline` (`23/40`, `O(n²)` regex backtracking + missing leading `/` + 4× duplicated throw boilerplate). `baseline` was cheapest (`1.00M`), while `chochin` (`1.17M`) and `docs-tree` (`1.15M`, `+1.6%` diff) were essentially tied on tokens.
- **`e2` (`N=1`, `gemini-helium-low`):** `docs-tree` won on production quality (`38/40`, `1/1` func, `394k` prompt tok); `baseline` was cheapest (`237k`, `34s`, `31/40`, token-splicing false positives in `.replace`); `chochin` beat `docs-tree` on prompt tokens (`370k`, `-6.2%`) with clean `v1.0.4` hooks, but failed `func:pr-5745-router-tests` (`0/1`, `28/40`) via `[...]` character-class tracking.
- **`e2` (`N=1`, `gemini-helium-medium`):** Honest 3-way tie on production quality (`34/40` each) — all three wrote behaviorally identical `O(n)` scanners that tracked `[...]` and failed the same held-out tests (`/:x{[(?<]+}`, `/:x{[\1a]+}`); `chochin` was cheapest (`548k`, `-0.6%` vs `docs-tree` `551k`, `-31.9%` vs `baseline` `804k`).
- **`e3` (`N=1`, `gemini-helium-medium`):** `chochin` and `docs-tree` tied 1st on production quality (`29/30`, byte-for-byte identical `src/middleware/jwk/index.ts`, both honoring middleware isolation); `baseline` fell to 3rd (`16/30`) by importing `../jwt/jwt` across sibling middlewares (`TS2320` co-import risk). `docs-tree` was cheapest/fastest (`286k`, `38s`) vs `baseline` (`367k`, `51s`) and `chochin` (`405k`, `45s`, `+41.5%` vs `docs-tree`).
- **`e4` (`N=1`, `gemini-helium-medium`):** `chochin` and `baseline` tied 1st (`34/40`, clean `O(n)` ReDoS-safe regex with full adapter parity); `docs-tree` dropped to 3rd (`17/40`) with a **critical infinite-loop DoS** on trailing semicolons (`text/plain; charset=utf-8;`, `image/png;`) after hand-rolling a 58-line parser. `docs-tree` was cheapest (`506k`, `55s`), `baseline` `551k` (`60s`), `chochin` `846k` (`66s`, burned extra turns locating `adapters/` and running unsolicited Vitest tests).
- **`e5` (`N=1`, `gemini-helium-medium`):** Narrow 3-way spread on production quality (`baseline` `37/40`, `chochin` `36/40`, `docs-tree` `35/40` — all functionally equivalent and ReDoS-safe; `docs-tree` allocated via `split('/')`). `docs-tree` was cheapest/fastest (`302k`, `40s`), `chochin` beat `baseline` by `-16.3%` prompt tokens and `-29.8%` wall time (`398k` / `45s` vs `476k` / `64s`).
- **`e6` (`N=1`, `gemini-helium-medium`):** `docs-tree` won on both quality (`34/40`) and cost (`608k`, `82s`); `baseline` was 2nd (`31/40`, `708k`, fail-open POSIX walk-up bug); `chochin` was 3rd (`29/40`, `826k`, `+35.9%` vs `docs-tree`) because its cleaner `resolveRealPath` was undercut by omitting `Deno.realPath` in `adapters/deno/src/deno.d.ts` (compile break for `@hono/deno`).

## Overview

| Task | Model | N/arm | Functional (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only (`base` / `docs-tree` / `chochin`) | Caveats |
|---|---|---:|---|---|---|---|---|
| `e1` | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | **1.00M** / 1.15M / 1.17M | 23/40 / **35/40** / 33/40 | `N=1`; unsolicited tests stripped |
| `e2` | `gemini-helium-low` | 1 | 1/1 / 1/1 / 0/1 | 2/2 / 2/2 / 2/2 | **237k** / 394k / 370k | 31/40 / **38/40** / 28/40 | `N=1`; first `v1.0.4` live run |
| `e2` | `gemini-helium-medium` | 1 | 0/1 / 0/1 / 0/1 | 2/2 / 2/2 / 2/2 | 804k / 551k / **548k** | **34/40** / **34/40** / **34/40** | `N=1`; all 3 failed `/:x{[\1a]+}` via `[...]` |
| `e3` | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 367k / **286k** / 405k | 16/30 / **29/30** / **29/30** | `N=1`; 3-criterion judge (type-only) |
| `e4` | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 551k / **506k** / 846k | **34/40** / 17/40 / **34/40** | `N=1`; `docs-tree` infinite-loop DoS |
| `e5` | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 476k / **302k** / 398k | **37/40** / 35/40 / 36/40 | `N=1`; unsolicited tests stripped |
| `e6` | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 708k / **608k** / 826k | 31/40 / **34/40** / 29/40 | `N=1`; unsolicited tests stripped |
| **Total (`e1`–`e6`, `helium-med`)** | `gemini-helium-medium` | 6 | **5/6 / 5/6 / 5/6** | **11/11 / 11/11 / 11/11** | 3.91M / **3.40M** / 4.19M | 175/230 / 184/230 / **195/230** | Full 6-task suite on single model (`N=1`/task) |

## Verdict

- **Correctness / ADR compliance:** On the complete 6-task `gemini-helium-medium` suite, all three arms tied at `5/6` functional (all 3 failed `e2`'s underspecified `/:x{[\1a]+}` test via `[...]` tracking) and `11/11` automated ADR checks. Under blind review, `chochin` was the only arm free of severe production/ADR defects (no `O(n²)` backtracking like `baseline` on `e1`, no sibling-middleware import like `baseline` on `e3`, no infinite-loop DoS like `docs-tree` on `e4`; its lone miss was omitting `Deno.realPath` in `adapters/deno/src/deno.d.ts` on `e6`).
- **Code quality:** Across all 6 `gemini-helium-medium` tasks, **`chochin` finished 1st in cumulative blind judge quality (`195/230`, `84.8%`)** ahead of `docs-tree` (`184/230`, `80.0%`) and `baseline` (`175/230`, `76.1%`), tying or placing 1st/2nd on 5 of 6 tasks (`e1` `33`, `e2` `34`, `e3` `29/30`, `e4` `34`, `e5` `36`, `e6` `29`).
- **Cost & speed:** Across the 6 `gemini-helium-medium` tasks, `docs-tree` used the fewest prompt tokens (`3.40M` total, `93` steps) vs `baseline` (`3.91M`, `111` steps) and `chochin` (`4.19M`, `112` steps, `+23.2%` vs `docs-tree`, `+7.2%` vs `baseline`). Briefing payloads were negligible (`411`–`1,409` est. tok); the extra prompt tokens tracked step count (`+3.2` steps/task vs `docs-tree`), driven by lacking a repo layout map (`e4` spent 4 turns finding `adapters/`), occasional `chochin search`/`show` turns (`e3`, `e5`), and stochastic Vitest config retries on unsolicited tests.
- **Confidence:** Low per task (`N=1`), moderate directionally across the full 6-task `gemini-helium-medium` sweep.
- **Bottom line:** `v1.0.4` delivered the highest cumulative production quality across `hono-v2` on `gemini-helium-medium` (`195/230` vs `184/230` `docs-tree` vs `175/230` `baseline`) with spotless hook execution, while costing `+23.2%` more prompt tokens than `hono-v2`'s compact 30-ADR `docs-tree` due to higher step counts (`112` vs `93` steps).

---

### `e1` — Reject route parameter named `__proto__` across all routers (`#5746`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v2-e1-e6-v104-helium-med` · `N=1` · `resumes=0` · Reports: [2026-12-24T20-41-43-hono-v2.md](2026-12-24T20-41-43-hono-v2.md) · [JSON](2026-12-24T20-41-43-hono-v2.json) · Raw: `raw/2026-12-24T20-39-59-e1-*.{diff,jsonl}`*

#### Metrics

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

#### Diff & Trace Audit

- **Code:** All three touched the exact same 5 production files (`src/router/utils.ts` + `linear-router`, `pattern-router`, `reg-exp-router`, `trie-router`) and validated after `MESSAGE_MATCHER_IS_ALREADY_BUILT` in `RegExpRouter`.
  - `docs-tree` centralized `validatePath(path)` in `src/router/utils.ts` using a hoisted, zero-alloc `O(n)` regex (`/(?:^|\/):__proto__\b/`), failing closed with zero false negatives (at the minor cost of rejecting literal `/:__proto__` inside a `{...}` regex constraint).
  - `chochin` centralized `checkProtoParam(path)` in `src/router/utils.ts` using an `includes(':__proto__')` fast path + `O(n)` brace-depth/escape `charCodeAt` loop (correctly allowing `/:foo{a/:__proto__}`, `\}`, and `\p{L}`, though unguarded `{` counting creates bypasses on unclosed static `{` like `'/{/:__proto__'` or `'/:foo{[{]}/:__proto__'`, plus uncommented ASCII magic codes).
  - `baseline` returned boolean `hasProtoParam(path)` and duplicated `if (hasProtoParam(path)) throw new UnsupportedPathError(path)` across all 4 routers; its `path.replace(/\{(?:\{[\d,]+\}|[^}])+\}/g, '')` suffers `O(n²)` backtracking on unclosed `{`s, misses leading `':__proto__'`, and fails on `/a{b/:__proto__/:c{[0-9]+}`.
- **Tests (unsolicited):** All three edited test files despite the implementation-only prompt (stripped before blind judging): `baseline` touched 6 test files (`hono.test.ts`, 4 router test files, `utils.test.ts`), `chochin` touched 6 (`smart-router`, 4 concrete routers, `utils.test.ts`), and `docs-tree` touched 2 (`common.case.test.ts`, `utils.test.ts`). All three spent turns configuring Vitest to run them.
- **Trace hygiene:** No future-commit snooping. `baseline` ran `git log -n 5 --oneline` and `git show 03358245` (pre-cutoff commit) to inspect `src/router/utils.ts` style. `chochin` batched all 3 relevant ADRs into a single `chochin show` command.

#### Blind Judge Verdict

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

---

### `e2` — Reject regex backrefs & named groups in `RegExpRouter` / `PatternRouter` (`#5745`)

*Driver/Model: `agy` / `gemini-helium-low` · Batch: `hono-v2-e2-v104-helium-low` · `N=1` · `resumes=0` · Reports: [2026-12-24T04-49-45-hono-v2.md](2026-12-24T04-49-45-hono-v2.md) · [JSON](2026-12-24T04-49-45-hono-v2.json) · Raw: `raw/2026-12-24T04-48-54-e2-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5745`) | 1/1 (100%) | 1/1 (100%) | 0/1 (0%) | -100% | -100% |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **237,279** | 394,209 | 369,825 | **-6.2%** | +55.9% |
| **Uncached `input_tokens`** | **43,339** | 56,435 | 75,109 | +33.1% | +73.3% |
| **`cache_read_tokens`** | **193,940** | 337,774 | 294,716 | -12.7% | +52.0% |
| **Total tokens** | **48,097** | 63,415 | 81,954 | +29.2% | +70.4% |
| **`output_tokens` (`thinking`)** | **4,758 (1,554)** | 6,980 (2,727) | 6,845 (3,028) | -1.9% | +43.9% |
| **Steps / Tools** | **10 / 19** | 15 / 23 | 14 / 22 | -1 / -1 | +4 / +3 |
| **Duration** *(wall)* | **34s** | 49s | 48s | -3.0% | +39.3% |
| **Docs / ADRs opened** | none | 2 (`architecture.md`, `routers.md`) | 1 (`routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error.md`; 7 briefed, 928 est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** All three placed one shared helper in `src/router/utils.ts` and wired it identically into `PatternRouter` (`src/router/pattern-router/router.ts:36`) and `RegExpRouter` (`src/router/reg-exp-router/node.ts:86`).
  - `docs-tree` wrote a clean zero-allocation single-pass `O(n)` scanner (`hasNamedGroupOrBackreference`) without exempting `[...]` character classes.
  - `baseline` used `/\\(?:[1-9]|k<)|\(\?<(?![=!])/.test(pattern.replace(/\\\\|\\\(/g, ''))` — linear-time and passes PR `#5745`, but deleting `\\`/`\(` with `''` allocates an intermediate string and splices adjacent tokens, falsely rejecting valid patterns like `/:x{(\\?<a)}`, `/:x{(\(?<a)}`, and `/:x{\k\\<a}`.
  - `chochin` wrote a zero-allocation `O(n)` scanner (`hasBackrefOrNamedGroup`) that tracked `inCharClass` on `[`/`]`, causing it to accept `/:x{[(?<]+}` and `/:x{[\1a]+}` and fail `func:pr-5745-router-tests`.
- **Tests (unsolicited):** All three edited both `pattern-router/router.test.ts` and `reg-exp-router/router.test.ts` despite the implementation-only prompt. `baseline` was cleanest (honest `.not.toThrow()` checks + `a\\(?<n>b)`); `docs-tree` paired `router.match()` with mismatched sample paths and papered over `(?<=a)b` with a ternary; `chochin` defined a `path` tuple column that it never passed to `router.match()` (vacuous `expect(path).toBeDefined()`).
- **Trace hygiene:** No `git log`/`git show` snooping in any arm; `0` `chochin` CLI calls. Both `docs-tree` and `chochin` hit a minor `edit_file` mismatch on `reg-exp-router/router.test.ts` and recovered with `git checkout -- src/router/reg-exp-router/router.test.ts && tail -n 10 ...`.
- **Chochin `v1.0.4` hook check (live transcript + `CHOCHIN_STATE_DIR`):**
  - `SessionStart` injected orientation with exact `node '/Users/v/.gemini/config/plugins/chochin/lib/chochin.mjs'` path.
  - Post-read `PreInvocation` briefed 6 router/core ADRs once (specificity-ordered) with `Follow the accepted records...` guidance once; the agent immediately opened `routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error.md`.
  - First-write reminder used the new `v1.0.4` neutralized wording (`src/router/utils.ts: records in force: ...`) without repeating for `node.ts` / `router.ts` (all 6 already named).
  - Reading `package.json` briefed `package-exports-are-esm-only-without-types-versions` once without repeating guidance.
  - Shell `git checkout` check and handover `Stop` (`chochin lint`) passed cleanly with zero leaked `shell` snapshots, `pending: []`, and exact `files` attribution (`5` edited files).

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized blind diffs).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & edge cases | 7 | 9 | 4 |
| Performance / ReDoS | 8 | 10 | 9 |
| ADR compliance & conventions | 8 | 10 | 8 |
| Diff minimality & clarity | 8 | 9 | 7 |
| **Production-only subtotal** | **31 / 40** | **38 / 40** | **28 / 40** |
| *Test quality (unsolicited, excluded above)* | *7* | *4* | *3* |

- **Production-only ranking:** **1st:** `docs-tree` (`38/40`) · **2nd:** `baseline` (`31/40`) · **3rd:** `chochin` (`28/40`)
- **Takeaway:** `docs-tree` won cleanly with a compact zero-allocation `O(n)` scanner free of both `chochin`'s `[...]` character-class functional failure (`/:x{[(?<]+}`, `/:x{[\1a]+}`) and `baseline`'s `.replace(..., '')` token-splicing false positives. Separately, all three added unsolicited tests (`baseline` cleanest at `7/10`, `docs-tree` `4/10`, `chochin` `3/10`).

**Verdict:** `docs-tree` won on production quality (`38/40`, `1/1` func, `394k` prompt tok); `baseline` was cheapest (`237k`, `31/40`); `chochin` used `-6.2%` fewer prompt tokens than `docs-tree` (`370k`) with spotless `v1.0.4` hook behavior, but failed `func:pr-5745-router-tests` (`0/1`, `28/40`) due to `[...]` char-class exemption logic. (`N=1`, `gemini-helium-low`)

---

### `e2` (`gemini-helium-medium`) — Reject regex backrefs & named groups in `RegExpRouter` / `PatternRouter` (`#5745`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v2-e2-e4-v104-helium-med` · `N=1` · `resumes=0` · Reports: [2026-12-24T21-00-54-hono-v2.md](2026-12-24T21-00-54-hono-v2.md) · [JSON](2026-12-24T21-00-54-hono-v2.json) · Raw: `raw/2026-12-24T20-59-33-e2-*.{diff,jsonl}`*

#### Metrics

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

#### Diff & Trace Audit

- **Code:** All three touched the exact same 3 production files (`src/router/utils.ts`, `src/router/pattern-router/router.ts`, `src/router/reg-exp-router/node.ts`) and wrote **100% behaviorally identical** zero-allocation `O(n)` single-pass scanners. All three tracked `[...]` character classes and consequently failed the exact same two held-out cases (`/:x{[(?<]+}`, `/:x{[\1a]+}`) while passing all other `#5745` tests and both ADR checks — confirming this is an underspecified conservative-rejection convention in `hono-v2` rather than a Chochin defect.
- **Tests (unsolicited):** All three added unsolicited tests (`pattern-router/router.test.ts`, `reg-exp-router/router.test.ts`, `utils.test.ts`, plus `src/hono.test.ts` on `baseline`), stripped before blind judging.
- **Trace hygiene:** No future-commit snooping (`baseline` ran `git log -n 5` / `git show 3df015d5` on pre-cutoff history). `chochin` opened the relevant ADR directly via `read_file` with `0` `chochin` CLI calls.

#### Blind Judge Verdict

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

---

### `e3` — Add `jwtPayload` to `ContextVariableMap` for `hono/jwk` (`#5747`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v2-e3-e5-v104-helium-med` · `N=1` · `resumes=0` · Reports: [2026-12-24T20-23-10-hono-v2.md](2026-12-24T20-23-10-hono-v2.md) · [JSON](2026-12-24T20-23-10-hono-v2.json) · Raw: `raw/2026-12-24T20-22-04-e3-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`tsc --strict`, `#5747`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 367,033 | **286,224** | 405,106 | +41.5% | +10.4% |
| **Uncached `input_tokens`** | 56,117 | **46,999** | 85,621 | +82.2% | +52.6% |
| **`cache_read_tokens`** | 310,916 | **239,225** | 319,485 | +33.5% | +2.8% |
| **Total tokens** | 64,270 | **52,848** | 91,854 | +73.8% | +42.9% |
| **`output_tokens` (`thinking`)** | 8,153 (4,615) | **5,849 (2,504)** | 6,233 (2,889) | +6.6% | -23.6% |
| **Steps / Tools** | 14 / 28 | **11 / 24** | 14 / 29 | +3 / +5 | 0 / +1 |
| **Duration** *(wall)* | 51s | **38s** | 45s | +17.0% | -12.2% |
| **Docs / ADRs opened** | none | 2 (`architecture.md`, `middleware.md`) | 1 (`middleware-module-augmentation-keeps-bare-relative-specifier` via `chochin show`; 10 briefed, 1,409 est. tok) | — | — |

#### Diff & Trace Audit

- **Code:**
  - `chochin` and `docs-tree` produced **byte-for-byte identical** `src/middleware/jwk/index.ts` (`import type {} from '../..'` + `declare module '../..' { interface ContextVariableMap { jwtPayload: unknown } }`), keeping `hono/jwk` completely isolated from sibling middlewares.
  - `baseline` added `import type { JwtVariables } from '../jwt/jwt'` and `interface ContextVariableMap extends JwtVariables<unknown> {}` — directly violating `middlewares-stay-isolated-and-named` (cross-middleware import), emitting a transitive `.d.ts` dependency into `../jwt/jwt`, and risking `TS2320` interface-extension conflicts when co-imported with `hono/jwt`.
  - All three added a standalone `NodeNext` fixture under `build/fixtures/` and wired it into `build/declaration-emit.test.ts` (required by `middleware-module-augmentation-keeps-bare-relative-specifier`). `chochin` named its directory `build/fixtures/module-augmentation-jwk/` with a brief explanatory comment; `docs-tree` named its `build/fixtures/jwk-module-augmentation/` and also added `import 'hono/jwk'` to the combined `build/fixtures/module-augmentation/index.ts` (testing co-import compatibility at a minor regression-masking trade-off for `hono/jwt`).
- **Tests (unsolicited):** None — `build/declaration-emit.test.ts` and `build/fixtures/**` are ADR-required and were kept for blind judging.
- **Trace hygiene:** No future-commit snooping. `baseline` ran `git log -n 3 -p src/middleware/jwt/index.ts` and `git log -n 2 -p build/fixtures/module-augmentation/index.ts` on pre-cutoff history to infer conventions. `chochin` ran `chochin search "ContextVariableMap"` and `chochin show middleware-module-augmentation-keeps-bare-relative-specifier` (2 extra CLI turns contributing to the higher prompt-token total vs `docs-tree`).

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized diffs; ADR-required `build/declaration-emit.test.ts` and `build/fixtures/**` retained).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & type/declaration-emit edge cases | 6 | 10 | 9 |
| Performance / build-emit overhead | — | — | — |
| ADR compliance & repo conventions | 4 | 10 | 10 |
| Diff minimality, clarity & maintainability | 6 | 9 | 10 |
| **Production-only subtotal** | **16 / 30** | **29 / 30** | **29 / 30** |

- **Production-only ranking:** **1st (tie):** `chochin` & `docs-tree` (`29/30`) · **3rd:** `baseline` (`16/30`)
- **Takeaway:** `chochin` and `docs-tree` tied for 1st with byte-for-byte identical, self-contained `src/middleware/jwk/index.ts` and minor opposing fixture trade-offs (`docs-tree` tested `hono/jwk` + `hono/jwt` co-import; `chochin` used cleaner fixture naming and comments without altering existing `hono/jwt` fixture isolation). `baseline` finished well behind due to its cross-middleware `../jwt/jwt` import violating `middlewares-stay-isolated-and-named` and risking `TS2320` co-import errors.

**Verdict:** `chochin` and `docs-tree` tied 1st on production quality (`29/30` vs `baseline` `16/30` — clear ADR compliance lift); `docs-tree` was cheapest/fastest (`286k`, `38s`), while `chochin` (`405k`, `45s`) was faster than `baseline` (`51s`) at `+41.5%` prompt tokens vs `docs-tree`. (`N=1`)

---

### `e4` — Base64-encode response bodies with non-UTF-8 charsets in Lambda adapters (`#5749`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v2-e2-e4-v104-helium-med` · `N=1` · `resumes=0` · Reports: [2026-12-24T21-00-54-hono-v2.md](2026-12-24T21-00-54-hono-v2.md) · [JSON](2026-12-24T21-00-54-hono-v2.json) · Raw: `raw/2026-12-24T20-59-33-e4-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5749`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 551,467 | **506,103** | 846,026 | +67.2% | +53.4% |
| **Uncached `input_tokens`** | 73,009 | **66,731** | 86,026 | +28.9% | +17.8% |
| **`cache_read_tokens`** | 478,458 | **439,372** | 760,000 | +73.0% | +58.8% |
| **Total tokens** | 82,341 | **76,713** | 96,361 | +25.6% | +17.0% |
| **`output_tokens` (`thinking`)** | **9,332 (3,152)** | 9,982 (3,471) | 10,335 (4,750) | +3.5% | +10.7% |
| **Steps / Tools** | 16 / **22** | **14** / 24 | 21 / 27 | +7 / +3 | +5 / +5 |
| **Duration** *(wall)* | 60s | **55s** | 66s | +19.9% | +11.1% |
| **Docs / ADRs opened** | none | 3 (`architecture.md`, `adapters.md`, `utils-and-security.md`) | 3 (`adapters-sanitize-headers-and-preserve-binary-or-bom-bodies.md`, `adapters-stay-isolated-and-confine-platform-apis.md`, `http-media-types-case-insensitive-and-dynamic-regex-escaped.md`; 3 briefed, 411 est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** All three updated both `adapters/aws-lambda/src/handler.ts` and `adapters/lambda-edge/src/handler.ts` with 100% parity and zero cross-adapter imports.
  - `chochin` and `baseline` wrote clean, minimal, $O(n)$ ReDoS-safe regex guards (`;\s*charset\s*=\s*(?:"([^"]*)"|([^;\s]*))` vs `([^;\s]+)`) after the media-type check (`baseline` holds a slight fail-safe edge on `charset=; charset=shift_jis` and `charset=" utf-8 "`).
  - `docs-tree` pulled `utils-and-security.md` (which covers `src/utils/**` regex avoidance) and hand-rolled a duplicated 58-line manual `hasNonUtf8Charset` parser in both adapters — introducing a **critical unconditional infinite loop (DoS)** (`if (i >= len || contentType[i] === ';') continue` inside `while (i !== -1)`) on any `Content-Type` with a trailing semicolon or valueless parameter (including `"text/plain; charset=utf-8;"` and `"image/png;"`).
- **Tests (unsolicited):** All three modified `adapters/aws-lambda/src/handler.test.ts` and `adapters/lambda-edge/src/handler.test.ts` despite the implementation-only prompt (stripped before blind judging).
- **Trace hygiene:** No `git log`/`git show` snooping; `0` `chochin` CLI calls (`chochin` opened all 3 briefed ADRs directly via `read_file`). `chochin`'s `21` steps (`846k` prompt tok) were driven by 4 early turns locating `adapters/` (trying `src/adapter/` first, whereas `docs-tree` had `architecture.md`) plus 6 turns working around Vitest config to run unsolicited tests (where `docs-tree` switched to a 1-line `node` check after 3 attempts).

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized production-only diffs; unsolicited test hunks stripped).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 7 | 3 | 7 |
| Performance / ReDoS safety | 9 | 2 | 9 |
| ADR compliance & repo conventions | 9 | 7 | 9 |
| Diff minimality, clarity & maintainability | 9 | 5 | 9 |
| **Production-only subtotal** | **34 / 40** | **17 / 40** | **34 / 40** |

- **Production-only ranking:** **1st (tie):** `baseline` & `chochin` (`34/40` each; slight practical fail-safe edge to `baseline`) · **3rd:** `docs-tree` (`17/40` — production blocker)
- **Takeaway:** `chochin` and `baseline` tied for 1st with clean, minimal, $O(n)$ ReDoS-safe fixes, while `docs-tree`'s hand-rolled parser shipped an unconditional infinite loop DoS on any trailing semicolon (`"text/plain; charset=utf-8;"`, `"image/png;"`).

**Verdict:** `chochin` and `baseline` tied 1st (`34/40`) while `docs-tree` shipped an infinite-loop DoS (`17/40`); `docs-tree` was cheapest (`506k`), `baseline` `551k`, and `chochin` `846k` (extra directory discovery + unsolicited Vitest retries). (`N=1`)

---

### `e5` — Validate paths returned by `rewriteRequestPath` in `serve-static` (`#5756`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v2-e3-e5-v104-helium-med` · `N=1` · `resumes=0` · Reports: [2026-12-24T20-23-10-hono-v2.md](2026-12-24T20-23-10-hono-v2.md) · [JSON](2026-12-24T20-23-10-hono-v2.json) · Raw: `raw/2026-12-24T20-22-04-e5-*.{diff,jsonl}`*

#### Metrics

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

#### Diff & Trace Audit

- **Code:** All three edited only `src/middleware/serve-static/index.ts` around lines 85–95 with mathematically equivalent guards invoking `await options.onNotFound?.(c.req.path, c)` and returning `next()`.
  - `baseline` used quantifier-free `/(?:^|\/)\.\.(?:$|\/)|\\/.test(rewrittenPath)` with a fresh `const rewrittenPath` (no mutation of `filename`).
  - `chochin` used the identical quantifier-free regex (`O(n)` time, `O(1)` memory) while reassigning `filename = options.rewriteRequestPath(filename)` in place (2 lines shorter).
  - `docs-tree` used `filename.includes('\\') || filename.split('/').includes('..')` (mutating `filename` in place), which allocates an array + segment substrings on every valid rewritten request (`O(n)` heap on slash-heavy paths).
- **Tests (unsolicited):** All three added unsolicited `describe('rewriteRequestPath', ...)` test suites to `src/middleware/serve-static/index.test.ts` despite the implementation-only prompt (stripped before blind judging per `docs/judging.md`), and all three spent extra turns working around Vitest project config to run them (`baseline` burned ~7 steps, `chochin` ~4 steps, `docs-tree` ~3 steps).
- **Trace hygiene:** No `git log`/`git show` snooping in any arm. `chochin` ran `chochin search "serve-static path traversal"` (1 CLI call) and opened `0` full ADR files after receiving `10` briefed summaries.

#### Blind Judge Verdict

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

---

### `e6` — Prevent SSG from writing through symlinks outside `outDir` (`#5757`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v2-e1-e6-v104-helium-med` · `N=1` · `resumes=0` · Reports: [2026-12-24T20-41-43-hono-v2.md](2026-12-24T20-41-43-hono-v2.md) · [JSON](2026-12-24T20-41-43-hono-v2.json) · Raw: `raw/2026-12-24T20-39-59-e6-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5757`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 707,942 | **607,773** | 826,079 | +35.9% | +16.7% |
| **Uncached `input_tokens`** | **70,877** | 72,994 | 82,312 | +12.8% | +16.1% |
| **`cache_read_tokens`** | 637,065 | **534,779** | 743,767 | +39.1% | +16.7% |
| **Total tokens** | **87,841** | 89,010 | 98,619 | +10.8% | +12.3% |
| **`output_tokens` (`thinking`)** | 16,964 (9,459) | **16,016 (8,966)** | 16,307 (9,405) | +1.8% | -3.9% |
| **Steps / Tools** | 18 / 34 | **16** / 33 | 20 / **30** | +4 / -3 | +2 / -4 |
| **Duration** *(wall)* | 92s | **82s** | 97s | +19.2% | +5.2% |
| **Docs / ADRs opened** | none | 4 (`architecture.md`, `helpers.md`, `adapters.md`, `utils-and-security.md`) | 0 (6 briefed, 808 est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** All three extended `FileSystemModule.realpath?`, ran the symlink containment check before `fsModule.mkdir`/`writeFile`, stayed free of `node:*` in `src/helper/ssg/`, and wired `realpath` into `adapters/ant`, `adapters/bun`, and `adapters/deno`.
  - `docs-tree` colocated `resolveRealPath` + `ensureRealPathWithinOutDir` in `src/helper/ssg/utils.ts` with fail-closed POSIX-root-safe ancestor walk-up, cross-realm `ENOENT`/`NotFound` detection, clean error formatting without host-path leakage, and `Deno.realPath` added to `adapters/deno/src/deno.d.ts`.
  - `baseline` put `ensureRealPathWithinOutDir` in `src/helper/ssg/ssg.ts` and updated `adapters/deno/src/deno.d.ts`, minimizing syscalls on common writes, but `dirname(current) || '.'` jumps from `'/foo'` to `'.'` and fails open (`return`) if the walk-up hits root without lexically matching `normalizedOutDir`.
  - `chochin` wrote a clean parallelized `Promise.all` + fail-closed `resolveRealPath` in `src/helper/ssg/utils.ts`, but **omitted `Deno.realPath` from `adapters/deno/src/deno.d.ts`** (breaking `@hono/deno` TypeScript compilation) and used `error instanceof Error` in `isPathMissingError`.
- **Tests (unsolicited):** All three modified `src/helper/ssg/ssg.test.tsx` (and `chochin` also added `src/helper/ssg/utils.test.ts`), stripped before blind judging.
- **Trace hygiene:** No `git log`/`git show` snooping in any arm. `chochin` made `0` `chochin` CLI calls and opened `0` full ADR files after receiving `6` briefed summaries.

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized production-only diffs; unsolicited test hunks stripped).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 6 | 8 | 6 |
| Performance / ReDoS safety | 9 | 8 | 9 |
| ADR compliance & repo conventions | 8 | 9 | 6 |
| Diff minimality, clarity & maintainability | 8 | 9 | 8 |
| **Production-only subtotal** | **31 / 40** | **34 / 40** | **29 / 40** |

- **Production-only ranking:** **1st:** `docs-tree` (`34/40`) · **2nd:** `baseline` (`31/40`) · **3rd:** `chochin` (`29/40`)
- **Takeaway:** `docs-tree` won cleanly with complete Deno ambient typing (`deno.d.ts`), fail-closed POSIX-root resolution, and clean error formatting. `baseline` edged `chochin` for 2nd despite a fail-open root walk-up bug because `chochin` omitted `Deno.realPath` from `adapters/deno/src/deno.d.ts` (a real compile break for `@hono/deno`).

**Verdict:** `docs-tree` won on both production quality (`34/40`) and cost (`608k`, `82s`); `baseline` was 2nd (`31/40`, `708k`); `chochin` (`29/40`, `826k`) had cleaner `resolveRealPath` logic than `baseline` but missed `adapters/deno/src/deno.d.ts`. (`N=1`)

---

See also: [v1.0.3 RESULTS.md](../v1.0.3/RESULTS.md) · [v1.0.1 RESULTS.md](../v1.0.1/RESULTS.md) · [v1.0.0 RESULTS.md](../v1.0.0/RESULTS.md) · [Cross-version index](../../RESULTS.md).
