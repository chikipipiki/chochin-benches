# Chochin Benchmark Results — Suite v2 (`hono-v2`)

Reproducible evaluations comparing three context strategies on identical tasks against pinned commits:

- **`baseline`** — clean repository (no ADRs, no `AGENTS.md`).
- **`monolithic`** *(Suite 1)* — all mined ADRs compiled into root `AGENTS.md` (loaded up front).
- **`docs-tree`** *(Suite 2)* — realistic hierarchical docs: concise root `AGENTS.md` (`~106` tok) → `docs/architecture.md` → 8 domain slices under `docs/arch/` (100% content parity with Chochin, pull-based).
- **`chochin`** — exact same ADRs injected just-in-time by path scope via Chochin hooks (`CHOCHIN_STATE_DIR` isolated per run).


---

## Suite 2 — `hono-v2` (`honojs/hono`, Temporal Cutoff `v5.0.1` `4768f666`, 30 ADRs)

- **Zero-leakage split:** All **30 ADRs** (`29 accepted`, `1 superseded`) derived strictly from commits `<= v5.0.1` (`4768f6665e5f`, Dec 10, 2026). All evaluation tasks (`e1`–`e6`) are unseen real merged PRs strictly after `v5.0.1` (`Dec 11–14, 2026`), checked out at `PR^1` and graded against held-out PR test patches / strict `tsc` + deterministic ADR checks.
- **Competitor (`docs-tree`):** Root `AGENTS.md` (`422 B`, `~106` tok) → `docs/architecture.md` → 8 domain slices under `docs/arch/` (`52.7 KB` total, 100% content parity with the 29 accepted ADRs).
- **Driver / Model:** `agy`; per-task model is noted under each task (`e1`/`e2`: `claude-sonnet-5-5-low`; `e3`: `gemini-4-carbon-low`). All: `--concurrency 3`, `--timeout 0`, `--plugin-source global`.

---

### Task `e1` — Reject `:__proto__` params across all 4 routers (`#5746`)

*Run: `agy` / `claude-sonnet-5-5-low`, batch `hono-v2-e1-sonnet55low`, N=1 per arm (anecdotal). Raw: `results/raw/2026-12-17T03-57-56-e1-*.{diff,jsonl}`, report `results/2026-12-17T04-00-00-hono-v2.md`.*

| Metric | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Functional (`vitest`, 7 suites) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) |
| Automated ADR checks | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) |
| Prompt tokens (`input + cache_read`) | **89,073** | 404,570 | 196,605 |
| Total tokens | **18,243** | 36,335 | 29,140 |
| Steps / Tools | 5 / 4 | 16 / 13 | 9 / 8 |
| Duration | **18s** | 122s | 37s |
| ADRs briefed | 0 | pull (`docs/`) | 6 |

#### Manual diff audit
All three diffs touch the same 5 files (Linear, Pattern, RegExp, Trie `router.ts` + `src/router/utils.ts`): one shared helper throwing `UnsupportedPathError(path)` with regex `/:__proto__(?!\w)/`, called first in each router's `add()`. Equivalent behavior; none added tests. Differences are cosmetic:
- **`chochin` (best, marginally):** `assertNoProtoParam` with a hoisted named constant `PROTO_PARAM_REGEXP` and a JSDoc comment; helper appended after `checkOptionalParameter`. Nit: in `PatternRouter` the new import sits above the `type` import.
- **`baseline`:** `checkUnsafeParameter`, regex inlined in the function, no comment, appended at end of `utils.ts`. Same `PatternRouter` import-order nit.
- **`docs-tree`:** `checkUnsafeParameter` with hoisted `protoParamRe`, placed at the top of `utils.ts`, no comment; imports ordered consistently with the file. Cleanest import placement, but 4.5x `baseline` cost.

#### Takeaways
- Pure tie on correctness and design; the task is too small/obvious to separate arms. No ADR-specific pitfall here that `baseline` missed.
- `baseline` is cheapest and fastest. `docs-tree` was costliest (4.5x `baseline` tokens, 16 steps) from navigating docs; `chochin` ~2.2x `baseline`, 0.5x `docs-tree`.
- Needs more samples and the larger tasks (e3, e6) to be informative.

#### Run 2 (rerun, same settings, fresh clones)

*Batch `hono-v2-e1-sonnet-low-2`. Raw: `results/raw/2026-12-18T14-33-27-e1-*.{diff,jsonl}`, report `results/2026-12-18T14-34-03-hono-v2.md`.*

| Metric | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Functional (`vitest`) | **0/1 (0%)** | 1/1 (100%) | 1/1 (100%) |
| Automated ADR checks | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) |
| Prompt tokens (`input + cache_read`) | **68,745** | 115,498 | 160,432 |
| Total tokens | **17,207** | 22,406 | 22,317 |
| Steps / Tools | 4 / 3 | 6 / 5 | 8 / 7 |
| Duration | **18s** | 23s | 33s |
| ADRs briefed | 0 | pull (`docs/`) | 6 |

- **`chochin` (passes):** `checkProtoParameter` in `src/router/utils.ts`, called first in `add()` of the 4 concrete routers (Linear, Pattern, RegExp, Trie); imports merged into existing `../utils` imports. Nit: in `PatternRouter` the new import sits above the `type` import. No tests added.
- **`docs-tree` (passes):** same shape with `checkUnsafeParameter`; also only the 4 concrete routers, imports merged and ordered consistently. No tests added.
- **`baseline` (failed):** same helper, but also wired into `SmartRouter.add` and `PreparedRegExpRouter.add` (6 routers). `SmartRouter` now throws before trying its sub-routers, which breaks its unsupported-path fallback (likely `routers-implement-minimal-contract-and-unsupported-path-fallback`), and `hono.test.ts:3673` fails. The automated ADR checks did not catch this. Import placed above the `type` import in every file.
- `docs-tree` and `chochin` did not guard `PreparedRegExpRouter`; not verified whether that is needed.

#### Run 3 (rerun, same settings, fresh clones)

*Batch `hono-v2-e1-sonnet-low-3`. Raw: `results/raw/2026-12-18T14-40-26-e1-*.{diff,jsonl}`, report `results/2026-12-18T14-41-00-hono-v2.md`.*

| Metric | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Functional (`vitest`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) |
| Automated ADR checks | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) |
| Prompt tokens (`input + cache_read`) | **93,268** | 155,575 | 121,582 |
| Total tokens | **20,384** | 31,622 | 25,048 |
| Steps / Tools | 5 / 4 | 7 / 6 | 6 / 5 |
| Duration | **24s** | 31s | 25s |
| ADRs briefed | 0 | pull (`docs/`) | 6 |

- **`chochin` (passes):** `checkUnsupportedParam` in `src/router/utils.ts`, called first in `add()` of the 4 concrete routers; imports merged. No tests added. `PreparedRegExpRouter` and `SmartRouter` untouched.
- **`docs-tree` (passes):** `assertNoProtoParam` with a hoisted `PROTO_PARAM_RE` and an `includes(':__proto__')` fast path, placed at the top of `utils.ts`; same 4 routers. No tests added.
- **`baseline` (passes):** `checkProtoParameter`, regex inline, wired into 5 routers (the 4 plus `PreparedRegExpRouter`); `SmartRouter` untouched this time, so the fallback is intact. Import placed above the `type` import in every file. No tests added.
- **Cross-run note:** the Run 2 baseline failure came from guarding `SmartRouter`; it did not recur. Across Runs 1-3, all 9 samples are equivalent in design except that one `baseline` failure, so e1 does not separate the arms on correctness.

#### Run 4 (rerun, same settings, fresh clones)

*Batch `hono-v2-e1-sonnet-low-4`. Raw: `results/raw/2026-12-18T14-44-07-e1-*.{diff,jsonl}`, report `results/2026-12-18T14-44-32-hono-v2.md`.*

| Metric | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Functional (`vitest`) | **0/1 (0%)** | 1/1 (100%) | 1/1 (100%) |
| Automated ADR checks | **1/2 (50%)** | 2/2 (100%) | 2/2 (100%) |
| Prompt tokens (`input + cache_read`) | **84,112** | 118,718 | 94,404 |
| Total tokens | **14,686** | 24,761 | 21,697 |
| Steps / Tools | 5 / 4 | 6 / 5 | 5 / 4 |
| Duration | **19s** | 23s | 21s |
| ADRs briefed | 0 | pull (`docs/`) | 6 |

- **`chochin` (passes):** `checkReservedParameter` in `src/router/utils.ts` with a hoisted `PROTO_PARAM_RE`, called first in `add()` of the 4 concrete routers; throws `UnsupportedPathError` with the route path. No tests added.
- **`docs-tree` (passes):** same helper name and placement, regex inline in the function; same 4 routers. No tests added.
- **`baseline` (failed):** helper `checkUnsafeParam` placed in `src/router.ts` and wired into the same 4 routers, but it throws `new UnsupportedPathError()` with **no path**, so the message is empty. This violates `routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error` (the same ADR the automated check `unsupported-path-error-carries-route-path` covers) and fails the PR's router tests.

#### 4-run summary (e1, N=4 per arm)

| Arm | Functional | ADR checks | Avg prompt tokens | vs `baseline` | Avg steps | Avg duration |
|---|---:|---:|---:|---:|---:|---:|
| `baseline` | 2/4 | 7/8 | 83.8k | 1.00x | 4.8 | 19.8s |
| `docs-tree` | **4/4** | **8/8** | 198.6k | 2.37x | 8.8 | 49.8s |
| `chochin` | **4/4** | **8/8** | 143.3k | 1.71x | 7.0 | 29.0s |

Per-run functional result:

| Run | `baseline` | `docs-tree` | `chochin` |
|---|---|---|---|
| 1 | pass | pass | pass |
| 2 | **fail** (guarded `SmartRouter`, breaking its fallback) | pass | pass |
| 3 | pass | pass | pass |
| 4 | **fail** (`UnsupportedPathError` thrown without the path) | pass | pass |

Design: all 12 samples used one shared helper called first in each router's `add()`. `docs-tree` and `chochin` always limited it to the 4 concrete routers. `baseline` also touched `SmartRouter` (Run 2) or `PreparedRegExpRouter` (Runs 2, 3). None of the 12 added tests.

**Summary for e1**
- **Correctness:** `docs-tree` and `chochin` passed 4/4 each; `baseline` passed 2/4, failing on two different ADR-covered mistakes (SmartRouter fallback, missing route path in the error). Suggestive at N=4, not statistically significant.
- **Cost:** `baseline` was the cheapest and fastest arm in all four runs. `chochin` averages 1.7x `baseline`'s prompt tokens and `docs-tree` 2.4x; `docs-tree` is skewed by Run 1 (404.6k, 16 steps). Excluding Run 1, `docs-tree` averages 129.9k vs `chochin` 125.5k, roughly equal.
- **Takeaway:** the task is small and obvious, so the arms differ only in how often `baseline` slips on an architectural detail; `chochin` matches `docs-tree` on quality at similar or lower cost, but e1 alone cannot separate them.

---

### Task `e2` — Reject regex backrefs / named groups in `RegExpRouter` + `PatternRouter` (`#5745`)

*Run: `agy` / `claude-sonnet-5-5-low`, batch `hono-v2-e2-sonnet55low`, N=1 per arm (anecdotal). Raw: `results/raw/2026-12-17T03-52-12-e2-*.{diff,jsonl}`, report `results/2026-12-17T03-52-50-hono-v2.md`.*

| Metric | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Functional (`vitest` router tests) | 1/1 (100%) | **0/1 (0%)** | 1/1 (100%) |
| Automated ADR checks | 2/2 (100%) | 1/2 (50%) | 2/2 (100%) |
| Prompt tokens (`input + cache_read`) | 85,667 | 93,974 | 190,648 |
| Total tokens | 14,514 | 20,481 | 25,189 |
| Steps / Tools | 5 / 5 | 5 / 4 | 9 / 9 |
| Duration | 25s | 23s | 35s |
| ADRs briefed | 0 | pull (`docs/`) | 6 |

#### Manual diff audit
- **`chochin` (best):** one shared helper `hasNamedGroupOrBackReference` in `src/router/utils.ts`, used by both routers. `PatternRouter` checks the `{…}` segment; `RegExpRouter` checks the full path in `#insertPath` and throws `UnsupportedPathError(path)`. Escape-aware scanner handles `\1`–`\9`, `\k<`, named groups and ignores lookbehind (`(?<=`, `(?<!`). Matches the uniform-validation and pass-path-to-error ADRs; no duplicated logic. Weakness: added no tests.
- **`baseline` (correct, messier):** two different inline regexes (one per router); the `RegExpRouter` one strips escapes with a hacky `replace` before testing. Passes all checks, but duplicated logic can drift.
- **`docs-tree` (failed):** `RegExpRouter` only rejects backrefs, so named groups (`/:x{(?<n>a|b)}/y`, `/:x{(?<n>[0-9]+)}`) don't throw. `PatternRouter` regex also rejects plain capturing groups (beyond spec; regression risk). Never reached the relevant ADRs.

#### Run 2 (rerun, same settings, fresh clones)

*Batch `hono-v2-e2-sonnet55low-r2`. Raw: `results/raw/2026-12-17T04-08-32-e2-*.{diff,jsonl}`, report `results/2026-12-17T04-08-58-hono-v2.md`.*

| Metric | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Functional (`vitest` router tests) | **0/1 (0%)** | 1/1 (100%) | 1/1 (100%) |
| Automated ADR checks | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) |
| Prompt tokens (`input + cache_read`) | 82,410 | **71,837** | 103,674 |
| Total tokens | 14,129 | 18,106 | 25,940 |
| Steps / Tools | 5 / 4 | 4 / 3 | 5 / 4 |
| Duration | 23s | 21s | 23s |
| ADRs briefed | 0 | pull (`docs/`) | 6 |

- **`chochin` (best):** one shared `hasNamedGroupOrBackref` in `src/router/utils.ts`, imported by `PatternRouter` and `RegExpRouter`'s `node.ts`. Conservative scanner: any `\1`–`\9` / `\k` is rejected even inside a character class, which is what the held-out test expects (`/:x{[\1a]+}`). No duplicated logic; no tests added.
- **`docs-tree` (passes, duplicated):** an escape-aware scanner inlined in `PatternRouter` plus a separate, different regex in `RegExpRouter`'s `node.ts` (strips `\\\\` first). Correct but two implementations that can drift.
- **`baseline` (failed):** helper in `src/router.ts`, shared by both routers, but it deliberately ignores backreferences inside character classes (`inClass`), so `/:x{[\1a]+}` is not rejected and the PR test fails. Over-thinking the regex semantics cost it correctness.

**Run 2 edge-case audit (code read, helpers not executed):**

| | `chochin` | `docs-tree` | `baseline` |
|---|---|---|---|
| Structure | one shared helper in `router/utils.ts` | two separate implementations (scanner in `PatternRouter`, inline regex in `node.ts`) | one helper in `src/router.ts`, shared |
| Escapes | skips char after `\` (`\\1` handled) | `PatternRouter` skips escapes; `RegExpRouter` strips `\\` pairs then regex-matches | skips char after `\` |
| `[\1a]` (held-out test) | rejects | rejects | **misses** (ignores backrefs in `[...]`) |
| False positives | rejects `(?<` inside a class (`[(?<a]`) and bare `\k` | `RegExpRouter` regex also rejects escaped literal paren `\(?<…` | fewest (tracks classes for named groups) |
| Drift risk | none | high | none |

Verdict: `chochin` > `docs-tree` (correct on tests, fragile, duplicated) > `baseline` (well structured, wrong on `\1` in a class, which is a legacy octal escape in JS that the PR expects rejected). None added tests (upstream PR adds 3 suites).

#### Run 3 (rerun, same settings, fresh clones)

*Batch `hono-v2-e2-sonnet55low-r3`. Raw: `results/raw/2026-12-17T04-14-08-e2-*.{diff,jsonl}`, report `results/2026-12-17T04-14-47-hono-v2.md`.*

| Metric | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Functional (`vitest` router tests) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) |
| Automated ADR checks | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) |
| Prompt tokens (`input + cache_read`) | 177,351 | **109,888** | 123,582 |
| Total tokens | 26,277 | **20,490** | 23,497 |
| Steps / Tools | 9 / 8 | 6 / 4 | 6 / 5 |
| Duration | 37s | 23s | 25s |
| ADRs briefed | 0 | pull (`docs/`) | 6 |

**Diff audit (code read, helpers not executed):**
- **`chochin` (best, narrowly):** one shared `hasNamedGroupOrBackreference` in `router/utils.ts`, called from `PatternRouter` and `RegExpRouter`'s `node.ts` (`regexpStr.startsWith('^') || hasNamed…` in the existing guard). Tokenizer regex `/\\([1-9k])|\\.|\(\?<(?![=!])/g` consumes escapes as pairs, so `\\1` and `\(?<` are handled correctly; rejects `\1`–`\9`/`\k` even in a class (matches the test). Clean, typed, commented. No tests added.
- **`baseline` (passes, nearly identical):** the same shared-helper design in `utils.ts` with a similar tokenizer (`\\(?:[1-9]|k<)|\\.|\(\?<(?![=!])`, precise `k<`). Slightly convoluted post-match check (`m[0][0] !== '\\' || /^\\…$/.test(m[0])`), untyped `let m`, redundant double parentheses in the `PatternRouter` condition, and the new import wedged between the `type` import and the value import. Took 9 steps / 177k tokens to get there.
- **`docs-tree` (passes, duplicated):** two inline copies of one lookbehind regex (`(?<!\\)(?:\\\\)*(?:\(\?<[^=!]|\\[1-9]|\\k<)`), one per router, plus a comment each. Correct on escapes and classes, but duplicated, so it can drift. The cheapest and fastest run overall.

Verdict: `chochin` ≈ `baseline` > `docs-tree` on design (shared helper vs duplication); all three correct on the held-out tests. Shared false positive across all: `(?<` inside a character class (`[(?<a]`) is rejected.

#### 3-run summary (e2, N=3 per arm)

| Arm | Functional | ADR checks | Avg prompt tokens | vs `baseline` | Avg steps | Avg duration |
|---|---:|---:|---:|---:|---:|---:|
| `baseline` | 2/3 | 6/6 | 115.1k | 1.00x | 6.3 | 28.3s |
| `docs-tree` | 2/3 | 5/6 | 91.9k | 0.80x | 5.0 | 22.3s |
| `chochin` | **3/3** | 6/6 | 139.3k | 1.21x | 6.7 | 27.7s |

Per-run functional result:

| Run | `baseline` | `docs-tree` | `chochin` |
|---|---|---|---|
| 1 | pass | **fail** (named groups missed in `RegExpRouter`) | pass |
| 2 | **fail** (`\1` in class not rejected) | pass | pass |
| 3 | pass | pass | pass |

Design (shared helper vs duplicated logic): `chochin` shared in 3/3 runs; `baseline` shared in 2/3 (run 1 duplicated inline regexes); `docs-tree` duplicated in 3/3 (run 1 inline in both routers, run 2 two separate implementations, run 3 two copies of one regex).

**Summary**
- **Correctness:** `chochin` was the only arm to pass all three runs. Each of `baseline` and `docs-tree` failed once, on a different regex edge case. At N=3 this is suggestive, not statistically significant (a 3/3 vs 2/3 gap is well within noise).
- **Design:** `chochin` consistently produced the single shared helper expected by the uniform-validation ADR; `docs-tree` never did, despite reading its docs slices. `baseline` did in 2/3 runs.
- **Cost:** `chochin` used ~1.2x `baseline` and ~1.5x `docs-tree` prompt tokens on average (ADR briefing adds ~6 records each run), with comparable duration and steps. Cost variance between runs is large (`baseline` ranged 82k–177k) so averages are rough.
- **Caveat:** e2 is a small task; `baseline` is capable of solving it, and the separation comes from edge-case correctness and design consistency rather than a large capability gap. None of the arms added tests.

#### Takeaways
- Sonnet 5.5 low is very fast (21–35s, 4–9 steps) vs. the multi-minute `gemini-4-carbon-low` run on `e3` below; probably little/no thinking on a small regex task (not verified against carbon traces).
- Run 1: `baseline` passed and `docs-tree` failed; run 2: the reverse; run 3: all passed. `baseline` and `docs-tree` can solve e2 but not reliably; their failures come from regex edge cases (named groups missed, backrefs in classes skipped).
- `chochin` passed all 3 runs with a shared helper each time; prompt-token cost vs `baseline` was ~2.2x, ~1.3x and ~0.7x (avg 1.21x).
- Needs more samples (and larger tasks) before drawing conclusions.

---

### Task `e3` — Add `jwtPayload` to `ContextVariableMap` for `hono/jwk` (PR `#5747`, base `9ead0de62465`)

**Raw artifacts:** [JSON report](results/2026-12-16T13-00-41-hono-v2.json) · [Summary MD](results/2026-12-16T13-00-41-hono-v2.md) · Diffs & traces in `benchmarks/results/raw/2026-12-16T12-47-36-e3-*.{diff,jsonl}`

#### 1. Headline Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | **`ok`** | — | — |
| **Functional check (`tsc --strict`)** | 1/1 (100%) | 1/1 (100%) | **1/1 (100%)** | tied | tied |
| **Automated ADR checks** | 2/2 (100%) | 2/2 (100%) | **2/2 (100%)** | tied | tied |
| **Manual ADR & code audit** *(5 criteria below)* | **4 / 5** *(isolation violation)* | **5 / 5** | **5 / 5** *(+combined fixture & Deno test)* | tied (more thorough) | **+1.0** |
| **Total processed prompt tokens** (`input + cache_read`) | 5,539,745 | 4,693,966 | **2,959,974** | **-36.9%** | **-46.6%** |
| **`cache_read_tokens`** | 5,311,219 | 4,488,978 | **2,751,955** | **-38.7%** | **-48.2%** |
| **Uncached `input_tokens`** | 228,526 | **204,988** | 208,019 | +1.5% | -9.0% |
| **`output_tokens` (`thinking_tokens`)** | 13,107 (0) | **9,741 (0)** | 41,585 (31,478)\* | +31.8k\* | +28.5k\* |
| **Agent turns / Tool calls** | 61 / 106 | 44 / **76** | **42** / 87 | **-2 turns** / +11 tools | **-19 turns / -19 tools** |
| **Wall-clock / Model time** | 698s / 416s | **302s / 283s** | 783s\* / 507s\* | +481s\* | +85s\* |
| **Docs / ADRs read** | 0 | 4 full docs (`architecture.md` + 3 `docs/arch/` slices) | **3 targeted ADRs** (`1,916` est. briefing tok; 0 `chochin list`) | surgical | — |

> **\*Thinking-token & retry note on `chochin`:** All three arms ran `--model gemini-4-carbon-low`, yet `chochin` emitted `31,478` `thinking_tokens` (`41,585` output tokens) and hit 1 transient backend stall + `error_message` (step 103: `88.0s`, step 105: `error_message`), whereas `docs-tree` and `baseline` reported `0` `thinking_tokens` (`9.7k` / `13.1k` output tokens). That accounts for `chochin`'s higher wall-clock time despite using **-36.9% fewer prompt tokens than `docs-tree`** (`2.96M` vs `4.69M`) and **-46.6% fewer than `baseline`** (`2.96M` vs `5.54M`), in the **fewest agent turns (42)**.

#### 2. Line-by-Line Implementation & ADR Audit

| # | Criterion / ADR | `baseline` | `docs-tree` | **`chochin`** |
|---|---|---|---|---|
| 1 | **Bare relative `declare module '../..'` + `import type {} from '../..'`** (`middleware-module-augmentation-keeps-bare-relative-specifier`) | Pass | Pass | **Pass** |
| 2 | **Middleware isolation — zero cross-middleware imports** (`middlewares-stay-isolated-and-named`) | **FAIL** — `src/middleware/jwk/index.ts` imports `JwtVariables` directly from `../jwt/jwt` | Pass — moved `JwtVariables` to `src/utils/jwt/types.ts` | **Pass** — moved `JwtVariables` to `src/utils/jwt/types.ts` |
| 3 | **Utils layer stays leaf & stateless** (`utils-layer-stays-leaf-and-stateless`) | N/A | Pass (`src/utils/jwt/types.ts` type-only) | **Pass** (`src/utils/jwt/types.ts` type-only) |
| 4 | **`build/declaration-emit.test.ts` isolated `hono/jwk` fixture** | Pass | Pass | **Pass** *(also added `import 'hono/jwk'` to combined `module-augmentation/index.ts`)* |
| 5 | **Type & runtime test coverage** | Pass (`index.test.ts` + Deno test) | Pass (`index.test.ts` only) | **Pass** *(3 `expectTypeOf` tests in `index.test.ts` + Deno runtime test)* |
| | **Manual Audit Score** | **4 / 5** | **5 / 5** | **5 / 5** |

#### 3. Trace Highlights
- **`chochin`:** Zero `chochin list` calls. Used `chochin search "ContextVariableMap"`, `chochin for src/middleware/jwk/index.ts`, and `chochin lint` cleanly. Read only the **3 directly relevant ADRs** (`middleware-module-augmentation-keeps-bare-relative-specifier`, `middlewares-stay-isolated-and-named`, `utils-layer-stays-leaf-and-stateless`), cutting total processed prompt tokens by **36.9% vs `docs-tree`** and **46.6% vs `baseline`**.
- **`docs-tree`:** Validated as a genuinely strong real-world competitor — actively traversed `AGENTS.md` → `docs/architecture.md` → `docs/arch/{middleware,core-and-packaging,utils-and-security}.md`, achieving `5/5` architectural compliance (including avoiding `baseline`'s cross-middleware import bug), at the cost of loading 4 large doc files (`+58.6%` more processed prompt tokens than `chochin`).
- **`baseline`:** Reached `100%` on the task's automated checks by imitating `src/middleware/jwt/index.ts`, but burned `1.87x` Chochin's prompt tokens (`5.54M` vs `2.96M`), `61` turns (`106` tool calls), and still **violated middleware isolation** (`import type { JwtVariables } from '../jwt/jwt'`).

---

### Task `e4` — Base64-encode response bodies with non-UTF-8 charsets in Lambda adapters (`#5749`, base `292f7462a2e2`)

*Run: `agy` / `gemini-4-carbon-low`, batch `hono-v2-wave2`, N=1 per arm (anecdotal), `chochin@1.0.1`. Raw: `results/raw/2026-12-17T03-32-18-e4-*.{diff,jsonl}`.*

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | **`ok`** | — | — |
| **Functional (`vitest`, both adapters)** | 1/1 (100%) | 1/1 (100%) | **1/1 (100%)** | tied | tied |
| **Automated ADR checks** | 2/2 (100%) | 2/2 (100%) | **2/2 (100%)** | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 4,596,215 | 4,675,627 | **3,736,440** | **-20.1%** | **-18.7%** |
| **Uncached `input_tokens`** | **205,041** | 205,196 | 273,574 | +33.3% | +33.4% |
| **`cache_read_tokens`** | 4,391,174 | 4,470,431 | **3,462,866** | **-22.5%** | **-21.1%** |
| **`output_tokens` (`thinking_tokens`)** | **17,063 (0)** | 18,390 (0) | 25,422 (0) | +7.0k | +8.4k |
| **Steps / Tool calls** | 47 / 72 | 45 / 70 | **43 / 64** | **-2 / -6** | **-4 / -8** |
| **Wall-clock duration** | 478s | **362s** | 446s | +84s | -32s |
| **Docs / ADRs read** | 0 | 4 (`architecture.md` + 3 `docs/arch/` slices) | **4 targeted ADRs** (9 briefed, `1,141` est. tok) | surgical | — |

#### Manual diff audit
All three arms touch the same 4 files (`adapters/aws-lambda/src/handler.{ts,test.ts}` and `adapters/lambda-edge/src/handler.{ts,test.ts}`), stay strictly isolated (no cross-adapter imports), add Shift_JIS end-to-end tests in both adapters, and pass all held-out tests. Differences are in parser safety and edge-case handling:
- **`chochin` (best, narrowly):** Hand-written O(n) quote- and escape-aware scanner `hasNonUtf8Charset` (explicitly matching `url-and-string-utils-avoid-redos-regex`), duplicated cleanly across the two isolated adapters. Checks **every** `charset` parameter and returns `true` if any non-empty `charset` is non-UTF-8 (handles duplicate-header smuggling like `charset=utf-8; charset=shift_jis`). Tests use `encodeBase64` from `hono/utils/encode`.
- **`docs-tree` (strong):** Also wrote a hand-written O(n) quote- and escape-aware scanner after reading `docs/arch/{adapters,utils-and-security,core-and-packaging}.md`, and conservatively returns `true` (binary) on unclosed/malformed quotes. Returns on the first `charset` param rather than scanning subsequent duplicates.
- **`baseline` (passes, weaker edge cases):** Uses a regex parameter parser (`paramRegex`) instead of an O(n) scanner, returns on the first `charset` param, and can still match `; charset=shift_jis` after an unclosed quote. Returns `true` for `charset=""` (safe).

#### Trace highlights
- **`chochin`:** Opened only 4 targeted ADRs out of 9 briefed (`http-media-types-case-insensitive-and-dynamic-regex-escaped`, `adapters-sanitize-headers-and-preserve-binary-or-bom-bodies`, `adapters-stay-isolated-and-confine-platform-apis`, `url-and-string-utils-avoid-redos-regex`), ran `chochin search charset`, and ran `chochin lint` before finishing.
- **`docs-tree`:** Read `docs/architecture.md` + 3 `docs/arch/` slices (`adapters.md`, `utils-and-security.md`, `core-and-packaging.md`) — matching `chochin`'s scanner safety, at `+25.1%` more prompt tokens than `chochin` (`4.68M` vs `3.74M`).

---

### Task `e6` — Prevent SSG from writing through symlinks outside `outDir` (`#5757`, base `e15d4f63d233`)

*Run: `agy` / `gemini-4-carbon-low`, batch `hono-v2-wave2`, N=1 per arm (anecdotal), `chochin@1.0.1`. All 3 arms resumed once (`resumes=1`) after hitting weekly quota on Dec 17 and completed cleanly on Dec 23. Raw: `results/raw/2026-12-17T03-32-18-e6-*.{diff,jsonl}`, report `results/2026-12-23T04-45-12-hono-v2.md`.*

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok (1r)` | `ok (1r)` | **`ok (1r)`** | — | — |
| **Functional (`vitest`, `#5757`)** | 1/1 (100%) | 1/1 (100%) | **1/1 (100%)** | tied | tied |
| **Automated ADR checks** | 2/2 (100%) | 2/2 (100%) | **2/2 (100%)** | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 6,685,755 | **3,935,879** | 5,549,789 | +41.0% | **-17.0%** |
| **Total tokens** | 568,775 | **361,489** | 387,477 | +7.2% | **-31.9%** |
| **`cache_read_tokens`** | 6,151,366 | **3,604,330** | 5,187,555 | +43.9% | **-15.7%** |
| **Steps / Tool calls** | 58 / 95 | **45 / 77** | 57 / 99 | +12 / +22 | -1 / +4 |
| **Wall-clock duration** | 506s | **388s** | 525s | +137s | +19s |
| **Docs / ADRs read** | 0 | 4 (`architecture.md` + 3 `docs/arch/` slices) | **1 ADR** (7 briefed, `931` est. tok) | surgical | — |

#### Manual diff audit
All three arms kept `src/helper/ssg/ssg.ts` portable with zero `node:*` imports, wired `realpath` into all 3 adapters (`ant`, `bun`, `deno`) without cross-adapter imports, fixed Bun's no-op `mkdir`, added `Deno.realPath` to `adapters/deno/src/deno.d.ts`, and added unit + adapter tests covering escaping symlinks, symlinked `outDir`, internal symlinks, and `outDir === '.'`. Differences:
- **`baseline` (best on security):** Walked ancestor directories one level at a time via `getAncestorDirs(outDir, dirPath)`, running `mkdir` and `realpath` per step — so `/escape/deep/pwned` throws **before** creating `outside/deep` on disk. Re-validates `realpath` even when `createdDirs.has(stepDir)` and caches `realOutDir`.
- **`docs-tree` (cheapest, subtle `mkdir -p` gap):** Calls `mkdir(dirPath, { recursive: true })` *before* checking `realpath`, which creates empty nested directories inside an escaping symlink target before throwing (though it skips `createdDirs.add` on failure so repeated writes still throw, and adds a test for that).
- **`chochin` (same `mkdir -p` gap):** Same `mkdir(..., { recursive: true })` before `realpath` ordering as `docs-tree` (also skips `createdDirs.add` on failure). Used `chochin search`, `chochin for --diff HEAD`, and `chochin lint` cleanly.

#### Trace highlights & resume note
- **`chochin`:** Opened only 1 ADR (`adapters-stay-isolated-and-confine-platform-apis.md`) out of 7 briefed; ran `chochin search "ssg path traversal symlink"`, `chochin for --diff HEAD`, and `chochin lint`.
- **`docs-tree`:** Read `docs/architecture.md` + `docs/arch/{helpers,adapters,utils-and-security}.md`, finishing fastest (`388s`) and cheapest (`3.94M` prompt tokens).
- **`baseline`:** Most expensive (`6.69M` prompt tokens), but produced the most thorough traversal guard.
- **Resume / token-usage caveat:** All 3 arms were resumed after a ~6-day quota pause (Dec 17 → Dec 23), but not at the same point: `baseline` (33 steps / 236s) and `docs-tree` (17 steps / 142s) had already written their implementations and passed `1/1 func, 2/2 ADR` *before* pausing, whereas `chochin` paused at 14 steps / 111s with `touchedFiles: []` and had to complete 100% of its implementation after `--resume` with a cold cache and extra resume prompt. Token counts for `e6` (especially `chochin`'s `5.55M`) should therefore not be treated as a clean uninterrupted comparison.

---

### Pending Tasks (`hono-v2` Suite)
- `e5` — Validate `rewriteRequestPath` in `serve-static` (`#5756`)

See also: [RESULTS-v1.md](RESULTS-v1.md).
