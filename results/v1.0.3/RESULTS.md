# Chochin Benchmark Results — `v1.0.3` (`hono-v2`)

- **Chochin:** `v1.0.3` (`package.json`, `node_modules/chochin`, and global `agy` plugin all aligned at `1.0.3`)
- **Suite:** `hono-v2` (temporal cutoff `v5.0.1` `4768f6665e5f`, 30 ADRs: 29 accepted / 1 superseded)
- **Arms:** `baseline` vs `docs-tree` vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--concurrency 3`, `--timeout 0`
- **Caveats:** Both tasks below are `N=1` per arm (directional only, not statistical proof). `chochin@1.0.3` writes `named:*`, `guidance:accepted`, and `write:*` keys into `CHOCHIN_STATE_DIR` alongside ADR slugs, so raw `adrsBriefed` in the saved JSON/MD reports overcounts (`22` for `e5`, `16` for `e2`); true unique ADR slug counts are noted below. Telemetry parsing is fixed in `lib/workspace.ts` for subsequent runs.

## Summary

- **`e5` (`N=1`, `gemini-helium-medium`):** 3-way tie on prod quality (`28/30`); `docs-tree` cheapest (`271k`, `39s`), `chochin` close to `baseline` (`352k` / `42s` vs `371k` / `65s`).
- **`e2` (`N=1`, `gemini-helium-low`):** `chochin` and `docs-tree` tied on prod quality (`36/40`) with `chochin` `-37.7%` cheaper (`317k` vs `508k`); `baseline` cheapest (`152k`) at `30/40`.

## Overview

| Task | Model | N/arm | Functional (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only (`base` / `docs-tree` / `chochin`) | Caveats |
|---|---|---:|---|---|---|---|---|
| `e5` | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 371k / **271k** / 352k | **28/30** / **28/30** / **28/30** | `N=1`; 3-criterion judge |
| `e2` | `gemini-helium-low` | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | **152k** / 508k / 317k | 30/40 / **36/40** / **36/40** | `N=1` |

## Verdict

- **Correctness / ADR compliance:** 3-way tie (`100%` functional and auto ADR on both tasks).
- **Code quality:** Blind `Gemini Neon (High)` judge tied `chochin` and `docs-tree` for 1st on both tasks (`28/30` on `e5`, `36/40` on `e2`); `baseline` tied on `e5` (`28/30`) and trailed on `e2` (`30/40`, allocating regex).
- **Cost & speed:** Split by task size/nav — on `e5`, `docs-tree` was cheapest (`271k`, `39s`) vs `chochin` (`352k`, `+29.7%`, `42s`) and `baseline` (`371k`, `65s`); on `e2`, `chochin` beat `docs-tree` by `-37.7%` (`317k` vs `508k`, `42s` vs `54s`), with `baseline` cheapest (`152k`, `32s`).
- **Confidence:** Low (`N=1` per task; directional only).
- **Bottom line:** `chochin` matched `docs-tree` on production quality on both tasks with fewer tokens on the multi-file router task (`e2`) and higher tokens on the trivial 1-file guard (`e5`). Needs higher `N` and larger tasks (`e3`/`e4`/`e6`) on `v1.0.3`.

---

### `e5` — Validate `rewriteRequestPath` in `serve-static` (`#5756`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v2-e5-helium-med` · `N=1` · `resumes=0` · Reports: [2026-12-24T02-02-36-hono-v2.md](2026-12-24T02-02-36-hono-v2.md) · [JSON](2026-12-24T02-02-36-hono-v2.json) · Raw: `raw/2026-12-24T02-01-30-e5-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5756`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 370,788 | **271,215** | 351,720 | +29.7% | -5.1% |
| **Uncached `input_tokens`** | 55,695 | **46,399** | 54,627 | +17.7% | -1.9% |
| **`cache_read_tokens`** | 315,093 | **224,816** | 297,093 | +32.1% | -5.7% |
| **Total tokens** | 60,830 | **51,166** | 59,709 | +16.7% | -1.8% |
| **`output_tokens` (`thinking`)** | 5,135 (2,441) | **4,767 (2,077)** | 5,082 (2,706) | +6.6% | -1.0% |
| **Steps / Tools** | 16 / 20 | **10** / 17 | 13 / **16** | +3 / -1 | -3 / -4 |
| **Duration** *(wall)* | 65s | **39s** | 42s | +7.5% | -36.0% |
| **Docs / ADRs opened** | none | 3 (`architecture.md`, `middleware.md`, `utils-and-security.md`) | 0 (10 briefed; 22 raw keys) | — | — |

#### Diff & Trace Audit

- **Code:** All three arms wrote essentially identical guards in `src/middleware/serve-static/index.ts` using `/(?:^|\/)\.\.(?:$|\/)|\\/` and calling `await options.onNotFound?.(c.req.path, c); return next();` (matching `serve-static`'s existing 404 flow). `chochin` and `docs-tree` share the exact `index.ts` blob (`56a49c4b`), reusing `filename`; `baseline` kept a non-mutating `rewrittenFilename` local.
- **Tests (unsolicited):** All three added `it.each` coverage for unsafe (`..`, backslashes) and safe (`..foo`, `foo..`, `a..b`) paths. `baseline` (9 unsafe / 5 safe) and `docs-tree` (9 / 4) also asserted `expect(isDir).not.toBeCalled()`; `chochin` (8 / 6) omitted that assertion but added exact `404 Not Found` and safe-path body assertions.
- **Trace hygiene:** `git log` not used in any arm; `0` `chochin` CLI calls.
- **Caveats:** `adrsBriefed` in the saved JSON shows `22` raw `shown[]` keys instead of the `10` true ADR slugs (pre-fix parser).

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized blind diffs).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & edge cases | 9 | 9 | 9 |
| Performance / ReDoS | — | — | — |
| ADR compliance & conventions | 10 | 10 | 10 |
| Diff minimality & clarity | 9 | 9 | 9 |
| **Production-only subtotal** | **28 / 30** | **28 / 30** | **28 / 30** |
| *Test quality (unsolicited, excluded above)* | *8* | *9* | *8* |

- **Production-only ranking:** **1st (tie):** `baseline`, `docs-tree`, and `chochin`
- **Takeaway:** Dead heat on production code across all three arms. Separately on unsolicited tests, `docs-tree` edged out `baseline` and `chochin` (`9` vs `8`/`8`) solely because `chochin` omitted `expect(isDir).not.toBeCalled()`.

**Verdict:** 3-way tie on production quality (`28/30` all arms); `docs-tree` was cheapest/fastest (`271k`, `39s`), `chochin` slightly cheaper and faster than `baseline` (`352k` / `42s` vs `371k` / `65s`). (`N=1`)

---

### `e2` — Reject regex backrefs & named groups in `RegExpRouter` / `PatternRouter` (`#5745`)

*Driver/Model: `agy` / `gemini-helium-low` · Batch: `hono-v2-e2-helium-low` · `N=1` · `resumes=0` · Reports: [2026-12-24T02-03-44-hono-v2.md](2026-12-24T02-03-44-hono-v2.md) · [JSON](2026-12-24T02-03-44-hono-v2.json) · Raw: `raw/2026-12-24T02-02-48-e2-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5745`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **151,808** | 508,477 | 317,013 | **-37.7%** | +108.8% |
| **Uncached `input_tokens`** | **34,381** | 66,267 | 48,080 | -27.4% | +39.8% |
| **`cache_read_tokens`** | **117,427** | 442,210 | 268,933 | -39.2% | +129.0% |
| **Total tokens** | **39,058** | 73,983 | 53,726 | -27.4% | +37.6% |
| **`output_tokens` (`thinking`)** | **4,677 (2,795)** | 7,716 (3,315) | 5,646 (2,692) | -26.8% | +20.7% |
| **Steps / Tools** | **8 / 12** | 18 / 27 | 13 / 18 | -5 / -9 | +5 / +6 |
| **Duration** *(wall)* | **32s** | 54s | 42s | -21.7% | +33.1% |
| **Docs / ADRs opened** | none | 2 (`architecture.md`, `routers.md`) | 1 (`routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error.md`; 6 briefed; 16 raw keys) | — | — |

#### Diff & Trace Audit

- **Code:** All three placed one shared helper in `src/router/utils.ts` and wired it into both `PatternRouter` and `RegExpRouter` (`node.ts`). `chochin` and `docs-tree` wrote zero-alloc single-pass `O(n)` scanners; `baseline` used a global regex (`/(\(\?<(?![=!])|\\[1-9]|\\k<)|\\./g`) that allocates a `RegExp` per call and `RegExpExecArray` per escaped token. All three handle escaped backslashes (`\\1`) and lookbehinds (`(?<=`, `(?<!`), and none parse `[...]` character classes (acceptable against PR `#5745` tests).
- **Tests (unsolicited):** `docs-tree` added unit tests to both `pattern-router/router.test.ts` and `reg-exp-router/router.test.ts` (minor flaw: `pattern-router/router.test.ts:70` checks `['/:x{\\(?<a}', '/<a']`, which passes because `?` makes `\(` optional rather than exercising `/(<a`); `baseline` and `chochin` added no tests.
- **Trace hygiene:** `git log` not used in any arm; `0` `chochin` CLI calls. `chochin` surgically opened the exact 1 relevant ADR and used **-37.7% fewer prompt tokens** than `docs-tree` (`317k` vs `508k`, `13` vs `18` steps).
- **Caveats:** `adrsBriefed` in the saved JSON shows `16` raw `shown[]` keys instead of the `6` true ADR slugs (pre-fix parser).

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized blind diffs).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & edge cases | 9 | 9 | 9 |
| Performance / ReDoS | 6 | 10 | 10 |
| ADR compliance & conventions | 7 | 9 | 8 |
| Diff minimality & clarity | 8 | 8 | 9 |
| **Production-only subtotal** | **30 / 40** | **36 / 40** | **36 / 40** |
| *Test quality (unsolicited, excluded above)* | *1* | *8* | *1* |

- **Production-only ranking:** **1st (tie):** `chochin` & `docs-tree` · **3rd:** `baseline`
- **Takeaway:** `chochin` and `docs-tree` tied at `36/40` on production code — `chochin` had the cleanest diff (zero-alloc `O(n)` loop, single `match?.[2]` guard, `continue` flow, docked only for abbreviating `hasNamedGroupOrBackref`), while `baseline` lagged on regex allocation overhead. Separately, `docs-tree` was the only arm to write unsolicited tests (with the minor `router.test.ts:70` flaw noted above).

**Verdict:** `chochin` and `docs-tree` tied on prod quality (`36/40`), with `chochin` using `-37.7%` fewer prompt tokens (`317k` vs `508k`); `baseline` was cheapest (`152k`) but trailed at `30/40`. (`N=1`)

---

See also: [v1.0.1 RESULTS.md](../v1.0.1/RESULTS.md) · [v1.0.0 RESULTS.md](../v1.0.0/RESULTS.md) · [Cross-version index](../../RESULTS.md).
