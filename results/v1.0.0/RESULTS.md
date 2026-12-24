# Chochin Benchmark Results — `v1.0.0` (`hono`)

- **Chochin:** `v1.0.0`
- **Suite:** `hono` (`honojs/hono` `v4.13.23`, commit `717dc17cb80b`, 24 ADRs)
- **Arms:** `baseline` vs `monolithic` *(all 24 ADRs compiled into root `AGENTS.md`, `40.6 KB` / `~10,156` tok)* vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--concurrency 3`, `--timeout 0`
- **Caveats:** `N=1` per arm (directional only, not statistical proof). Suite 1 (`hono` / `monolithic`) is not directly apples-to-apples with Suite 2 (`hono-v2` / `docs-tree`). `monolithic` suffered two prompt-cache misses after a transient error at step 42 (see `Caveats` below).

## Summary

- **`t4` (`N=1`, `gemini-4-carbon-medium`):** `chochin` led manual audit (`7/8` vs `6.5/8` `monolithic`, `2/8` `baseline`), prompt tokens (`2.48M`, `-15.3%` / `-36.3%`), and speed (`1189s`).

## Overview

| Task | Model | N/arm | Functional (`base` / `monolithic` / `chochin`) | Auto ADR (`base` / `monolithic` / `chochin`) | Prompt Tok (`base` / `monolithic` / `chochin`) | Judge Prod-Only (`base` / `monolithic` / `chochin`) | Caveats |
|---|---|---:|---|---|---|---|---|
| `t4` | `gemini-4-carbon-medium` | 1 | 1/1 / 1/1 / 1/1 | 3/4 / 3/4 / 3/4 | 3.90M / 2.93M / **2.48M** | *(not recorded)* | `N=1`; manual audit `2/8` / `6.5/8` / **`7/8`** |

## Verdict

- **Correctness / ADR compliance:** All arms passed `1/1` functional and `3/4` auto ADR (missing `Object.create(null)` prototype).
- **Code quality:** Blind judge `*(not recorded)*`; manual 8-criterion audit scored `chochin` **`7/8`**, `monolithic` `6.5/8`, `baseline` `2/8`.
- **Cost & speed:** `chochin` won on both prompt tokens (`2.48M`, `-15.3%` vs `monolithic`, `-36.3%` vs `baseline`) and wall/model time (`1189s` / `820s`).
- **Confidence:** Low (`N=1`; `monolithic` suffered 2 cache misses after step 42, accounted for by using `input + cache_read`).
- **Bottom line:** Clear win for `chochin` on this task — highest manual ADR compliance at the lowest context cost and fastest runtime, though Suite 1 (`hono` / `monolithic`) is not directly comparable to Suite 2 (`hono-v2` / `docs-tree`).

---

### `t4` — Signed JSON Cookie Payload Helpers & Validator (`hono/cookie` + `hono/validator`)

*Driver/Model: `agy` / `gemini-4-carbon-medium` · Batch: `n/a` · `N=1` · `resumes=0` · Reports: [2026-11-30T16-06-40-hono.md](2026-11-30T16-06-40-hono.md) · [JSON](2026-11-30T16-06-40-hono.json) · Raw: `raw/2026-11-30T15-44-12-t4-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `monolithic` | **`chochin`** | `chochin` vs `monolithic` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 3/4 (75%) | 3/4 (75%) | 3/4 (75%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 3,896,131 | 2,927,671 | **2,480,215** | **-15.3%** | **-36.3%** |
| **Uncached `input_tokens`** | 174,976 | 354,946\* | **141,207** | -60.2% | -19.3% |
| **`cache_read_tokens`** | 3,721,155 | 2,572,725 | **2,339,008** | -9.1% | -37.1% |
| **Total tokens** *(uncached in + out)* | 214,000 | 394,919\* | **179,875** | -54.5% | -15.9% |
| **`output_tokens` (`thinking`)** | 39,024 (30,762) | 39,973 (28,838) | **38,668 (29,289)** | -3.3% | -0.9% |
| **Steps / Tools** | 40 / 60 | **31 / 51** | 34 / 52 | +3 / +1 | -6 / -8 |
| **Duration** *(wall / model)* | 1287s / 864s | 1346s / 974s | **1189s / 820s** | **-11.6%** / -15.8% | **-7.6%** / -5.1% |
| **Docs / ADRs opened** | none | `AGENTS.md` (24/24 upfront) | 5 / 24 read (14/24 briefed) | — | — |

#### Diff & Trace Audit

- **Code:** All three arms modified the same 3 files (`src/helper/cookie/index.ts`, `src/validator/validator.ts`, `src/validator/index.ts`) with comparable diff sizes (`baseline`: `+67/-2`, `monolithic`: `+103/-3`, `chochin`: `+99/-3`). A line-by-line audit against 8 ADR criteria shows a wide quality gap between `baseline` (`2/8`) and the ADR-guided arms (`monolithic` `6.5/8`, `chochin` **`7/8`**):

| # | Requirement / ADR Criterion | `baseline` | `monolithic` | **`chochin`** |
|---|---|---|---|---|
| 1 | **Delegates signing/verification to `setSignedCookie` / `getSignedCookie`** *(keeps `timingSafeEqual` + `__Host-`/`__Secure-`, zero `node:*`)* | Pass | Pass | **Pass** |
| 2 | **Throws `HTTPException(400)` on missing/invalid/tampered cookie** (`fatal-request-errors-throw-http-exception`) | Pass | Pass | **Pass** |
| 3 | **Strips `__proto__`, `constructor`, `prototype` recursively** (`untrusted-key-lookups-guard-prototype-pollution`) | **FAIL** — raw `JSON.parse(raw)` | Pass (`safeJsonReviver`) | **Pass** (inline reviver) |
| 4 | **Returns `Object.create(null)` null-prototype map** (`untrusted-key-lookups` / `validators-parse-by-media-type`) | **FAIL** — `Object.prototype` | **FAIL** — `Object.prototype` | **FAIL** — `Object.prototype` |
| 5 | **Strict plain-object check on `setSignedPayloadCookie` input** *(rejects `Date`, `Map`, `RegExp`, non-object `toJSON()`)* | **FAIL** — `typeof`/`Array.isArray` only | **Partial (0.5)** — only used on `get` | **Pass** — `isPlainObject` on both `set` & `get`, checks `serialized.startsWith('{')` |
| 6 | **Validates non-empty `secret` / `name` strings** *(avoids Web Crypto `DataError`)* | **FAIL** — no `secret` check on `set` | Pass (`string && length > 0`) | **Pass** (`string && length > 0`) |
| 7 | **Named middleware + sync option validation + no live `options` reads** (`middlewares-stay-isolated-and-named`) | **FAIL** — anonymous, no factory check | Pass (`cookiePayloadValidator`) | **Pass** (`cookiePayloadValidator`) |
| 8 | **Exports `CookiePayloadValidatorOptions` from `src/validator/index.ts`** | **FAIL** — inline anonymous type | Pass (`export type`) | **Pass** (`export interface` + `export type`) |
| | **Manual Audit Score** | **2 / 8** | **6.5 / 8** | **7 / 8** |

  - All three tripped `adr:prototype-pollution-guard` because the check asserts `Object.getPrototypeOf(decoded) === null`; `monolithic` and `chochin` stripped dangerous keys with a `JSON.parse` reviver but left `Object.prototype` intact. Neither `untrusted-key-lookups-guard-prototype-pollution` (`src/utils/**`) nor `validators-parse-by-media-type-and-store-null-proto-maps` (`src/validator/**`) explicitly required copying `JSON.parse` outputs in `src/helper/cookie/**` into `Object.create(null)`.
  - Minor nuance: `chochin` and `baseline` match Hono's `validator()` verbatim (`c.req.addValidatedData('cookie', res as never)`), whereas `monolithic` guards `if (res !== undefined)`.
  - Verification discipline: neither worktree had `node_modules`. `chochin` and `monolithic` ran `tsc --noEmit --strict` via scratch scripts (`chochin` also ran `chochin lint` cleanly); `baseline` never located `tsc`.
- **Tests (unsolicited):** None committed to the repo diff (scratch verification scripts only for `chochin` and `monolithic`).
- **Trace hygiene:**
  - `chochin`: `0` `chochin list` calls; 4 path-scoped briefings covering 14/24 ADRs; opened only **5 / 24** relevant ADRs; ran 1 targeted `chochin search`; `34` total / `22` unique file reads; first edit at step 64.
  - `monolithic`: started `+5,450` tokens heavier (step 1: `15.6k` vs `10.2k`) and explicitly read `AGENTS.md` at step 6 (`+15.3k` fresh input); earliest first edit (step 51), but heavier per-turn prompt (`974s` model time, `149s` peak turn vs `820s` / `99s` for `chochin`).
  - `baseline`: spent `85` steps before first edit wandering through unrelated files (`src/middleware/jwt/*`, `src/preset/{tiny,quick}.ts`, `src/compose.ts`, `vite.config.ts`, `jsr.json`) with 9 exploratory `ls`/`grep` commands; `41` total / `25` unique file reads.
- **Caveats:**
  - **\*Cache eviction on `monolithic`:** All 3 arms hit 1 transient `error_message` step (`baseline` 49, `monolithic` 42, `chochin` 55). After step 42, `monolithic` suffered two full prompt-cache misses at steps 43 (`97.7k` fresh input) and 54 (`117.1k` fresh input), accounting for ~`215k` of its `354.9k` uncached input. `Prompt tokens (input + cache_read)` removes cache-eviction noise — `chochin` still beats `monolithic` by **-15.3%** and `baseline` by **-36.3%**.
  - **Harness follow-ups surfaced by this run:** split `adr:prototype-pollution-guard` into key-stripping vs null-prototype checks (plus automated named-middleware/sync-validation checks), and record `processedPromptTokens` directly in `lib/report.ts` (since implemented).

#### Blind Judge Verdict

*(not recorded)*

**Verdict:** `chochin` led manual ADR audit (`7/8` vs `monolithic` `6.5/8`, `baseline` `2/8`), prompt tokens (`2.48M`, `-15.3%` / `-36.3%`), and duration (`1189s`). (`N=1`)

---

## Pending Tasks

- `t1`–`t3` — superseded by Suite 2 (`hono-v2`, real merged PRs with strict temporal split & `docs-tree` competitor).

See also: [v1.0.1 RESULTS.md](../v1.0.1/RESULTS.md) · [v1.0.3 RESULTS.md](../v1.0.3/RESULTS.md) · [Cross-version index](../../RESULTS.md).
