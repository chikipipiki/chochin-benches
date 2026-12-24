# Chochin Benchmark Results — Suite v1

Reproducible evaluations comparing three context strategies on identical tasks against pinned commits:

- **`baseline`** — clean repository (no ADRs, no `AGENTS.md`).
- **`monolithic`** *(Suite 1)* — all mined ADRs compiled into root `AGENTS.md` (loaded up front).
- **`docs-tree`** *(Suite 2)* — realistic hierarchical docs: concise root `AGENTS.md` (`~106` tok) → `docs/architecture.md` → 8 domain slices under `docs/arch/` (100% content parity with Chochin, pull-based).
- **`chochin`** — exact same ADRs injected just-in-time by path scope via Chochin hooks (`CHOCHIN_STATE_DIR` isolated per run).


---

## Suite 1 — `honojs/hono` (`v4.13.23`, commit `717dc17cb80b`, 24 ADRs)

- **Driver / Model:** `agy` / `gemini-4-carbon-medium`
- **Monolithic `AGENTS.md` size:** `40.6 KB` (`~10,156` tokens)
- **Execution:** no timeout (`--timeout 0`), `--concurrency 3`, `--plugin-source global`

---

### `t4` — Signed JSON Cookie Payload Helpers & Validator (`hono/cookie` + `hono/validator`)

**Raw artifacts:** [JSON report](2026-11-30T16-06-40-hono.json) · [Summary MD](2026-11-30T16-06-40-hono.md) · Diffs & traces in `raw/2026-11-30T15-44-12-t4-*.{diff,jsonl}`

#### 1. Headline Metrics

| Metric | `baseline` | `monolithic` | **`chochin`** | `chochin` vs `monolithic` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | **`ok`** | — | — |
| **Functional check** | 1/1 (100%) | 1/1 (100%) | **1/1 (100%)** | tied | tied |
| **Automated ADR checks** | 3/4 (75%) | 3/4 (75%) | **3/4 (75%)** | tied | tied |
| **Manual ADR & code audit** *(8 criteria below)* | **2 / 8** | **6.5 / 8** | **7 / 8** | **+0.5** | **+5.0** |
| **Wall-clock duration** | 1287s | 1346s | **1189s** | **-157s (-11.7%)** | **-98s (-7.6%)** |
| **Model inference time** *(sum of turns)* | 864s | 974s | **820s** | **-154s (-15.8%)** | **-44s (-5.1%)** |
| **Max single-turn latency** | 106s | 149s | **99s** | -50s | -7s |
| **Billed uncached input + output (`total_tokens`)** | 214,000 | 394,919\* | **179,875** | **-54.5%** | **-15.9%** |
| **Uncached `input_tokens`** | 174,976 | 354,946\* | **141,207** | -60.2% | -19.3% |
| **`cache_read_tokens`** | 3,721,155 | 2,572,725 | **2,339,008** | **-9.1%** | **-37.1%** |
| **Total processed prompt tokens** (`input + cache_read`) | 3,896,131 | 2,927,671 | **2,480,215** | **-15.3%** | **-36.3%** |
| **`output_tokens` (`thinking_tokens`)** | 39,024 (30,762) | 39,973 (28,838) | **38,668 (29,289)** | -3.3% | -0.9% |
| **Agent turns / Tool calls** | 40 / 60 | **31 / 51** | 34 / 52 | +3 / +1 | **-6 / -8** |
| **File reads (total / unique)** | 41 / 25 | 36 / 24 | **34 / 22** *(incl. 5 ADRs)* | **-2 / -2** | **-7 / -3** |
| **First edit step** | step 85 | **step 51** | step 64 | +13 | **-21** |
| **ADRs exposed** | 0 / 24 | 24 / 24 upfront | **14 / 24 briefed (5 read)** | **-42% surface** | — |

> **\*Cache-eviction note on `monolithic`:** All three arms hit 1 transient `error_message` step mid-run (baseline step 49, monolithic step 42, chochin step 55). After step 42, `monolithic` suffered two full prompt-cache misses at steps 43 (`97.7k` fresh input) and 54 (`117.1k` fresh input), accounting for ~`215k` of its `354.9k` uncached input tokens. **Total processed prompt tokens (`input + cache_read`)** removes cache-eviction noise completely — and **`chochin` still beats `monolithic` by -15.3% (`2.48M` vs `2.93M`) and `baseline` by -36.3% (`2.48M` vs `3.90M`)**, while finishing fastest on both wall-clock (`1189s`) and model time (`820s`).

---

#### 2. Line-by-Line Implementation & ADR Compliance Audit

All three arms modified the exact same 3 files (`src/helper/cookie/index.ts`, `src/validator/validator.ts`, `src/validator/index.ts`) with comparable diff sizes (`baseline`: `+67/-2`, `monolithic`: `+103/-3`, `chochin`: `+99/-3`), and all three passed `func:roundtrip-and-tamper-rejection`, `adr:cookie-prefix-security`, `adr:validator-throws-http-exception`, and `adr:timing-safe-and-web-standards`.

A line-by-line audit against all relevant Hono ADRs exposes a stark quality gap between `baseline` and the two ADR-guided arms — and a slight edge for `chochin` over `monolithic`:

| # | Requirement / ADR Criterion | `baseline` | `monolithic` | **`chochin`** |
|---|---|---|---|---|
| 1 | **Delegates signing/verification to `setSignedCookie` / `getSignedCookie`** *(keeps `timingSafeEqual` + `__Host-`/`__Secure-` prefix enforcement, zero `node:*`)* | Pass | Pass | **Pass** |
| 2 | **Throws `HTTPException(400)` on missing/invalid/tampered cookie** (`fatal-request-errors-throw-http-exception`) | Pass | Pass | **Pass** |
| 3 | **Strips `__proto__`, `constructor`, `prototype` recursively from parsed JSON** (`untrusted-key-lookups-guard-prototype-pollution`) | **FAIL** — raw `JSON.parse(raw)` leaves all dangerous keys intact | Pass (`safeJsonReviver`) | **Pass** (inline `JSON.parse` reviver) |
| 4 | **Returns `Object.create(null)` null-prototype map** (`untrusted-key-lookups` / `validators-parse-by-media-type`) | **FAIL** — `Object.prototype` | **FAIL** — `Object.prototype` *(reviver strips keys, doesn't re-home onto `null` proto)* | **FAIL** — `Object.prototype` *(same)* |
| 5 | **Strict plain-object check on `setSignedPayloadCookie` input** *(rejects `Date`, `Map`, `RegExp`, custom `toJSON()` returning non-object)* | **FAIL** — `typeof`/`Array.isArray` only; `new Date()`/`Map` silently serialize | **Partial (0.5)** — defined `isPlainRecord` for `get`, forgot to use it on `set` | **Pass** — uses `isPlainObject` (`proto === null \|\| Object.prototype`) on **both** `set` & `get`, plus checks `serialized.startsWith('{')` |
| 6 | **Validates non-empty `secret` / `name` strings** *(avoids Web Crypto `DataError: Zero-length key`)* | **FAIL** — no `secret` check on `set`; truthy check only on `get` | Pass (`typeof === 'string' && length > 0`) | **Pass** (`typeof === 'string' && length > 0`) |
| 7 | **Named middleware + synchronous option validation + no live `options` reads** (`middlewares-stay-isolated-and-named`) | **FAIL** — anonymous `async (c, next) =>`, zero factory validation, reads `options.*` per request | Pass — validates upfront, destructures, returns `async function cookiePayloadValidator` | **Pass** — validates upfront, destructures, returns `async function cookiePayloadValidator` |
| 8 | **Exports `CookiePayloadValidatorOptions` type from `src/validator/index.ts`** | **FAIL** — anonymous inline options type | Pass (`export type`) | **Pass** (`export interface` + `export type`) |
| | **Manual Audit Score** | **2 / 8** | **6.5 / 8** | **7 / 8** |

##### Implementation Notes
- **Why all 3 tripped `adr:prototype-pollution-guard`:** The check asserts `Object.getPrototypeOf(decoded) === null`. Both `monolithic` and `chochin` defended against prototype pollution via a `JSON.parse` reviver dropping `__proto__`, `constructor`, and `prototype` at all nesting depths, which prevents own-key injection — but `JSON.parse` still constructs `Object.prototype` objects, so `'__proto__' in decoded` and `'toString' in decoded` remain `true` via prototype inheritance. Notably, the mined ADR `untrusted-key-lookups-guard-prototype-pollution` was scoped to `src/utils/**` (and worded *"Any utility under `src/utils/`..."*), while `validators-parse-by-media-type-and-store-null-proto-maps` was scoped to `src/validator/**` — neither explicitly stated that `JSON.parse` return values in `src/helper/cookie/**` must be copied into `Object.create(null)`.
- **Minor nuance in `validator.ts` (`c.req.addValidatedData`):** `chochin` and `baseline` match Hono's existing `validator()` verbatim (`c.req.addValidatedData('cookie', res as never)`), whereas `monolithic` guards `if (res !== undefined)` before calling `addValidatedData('cookie', res as {})`.
- **Verification discipline:** Neither Hono worktree had `node_modules`. Both `chochin` and `monolithic` wrote scratch verification scripts and ran `tsc --noEmit --strict` via the workspace TypeScript binary; `chochin` also ran `chochin lint` (`0 errors, 0 warnings`). `baseline` failed to locate `tsc` and never ran a typecheck.

---

#### 3. Execution & Context Behavior Analysis (from `.jsonl` Traces)

- **`chochin` (focused, zero bloat):**
  - **`SessionStart` anti-prefetch fix validated:** **0 `chochin list` calls.** Immediately opened the 4 target source files (`src/helper/cookie/index.ts`, `src/validator/index.ts`, `src/validator/validator.ts`, `src/utils/cookie.ts`).
  - **Surgical ADR loading:** Received 4 path-scoped hook briefings covering 14/24 ADRs (filtering out 10 unrelated ADRs across JSX, routers, adapters, streaming, and client). Explicitly opened only **5 / 24 ADR files** (all 5 directly relevant) and ran **1 targeted search** (`chochin search "cookie payload json signature base64 validator"`).
  - **Result:** Lowest context footprint (`2.48M` total prompt tokens), fewest file reads (`34` total / `22` unique), lowest model time (`820s`), fastest wall-clock (`1189s`), and highest code quality (`7/8`).
- **`monolithic` (high upfront tax, equal-ish quality):**
  - Step 1 started `+5,450` tokens heavier than `chochin` (`15.6k` vs `10.2k`) and step 6 explicitly read `AGENTS.md` (`+15.3k` fresh input) — carrying all 24 ADRs across every turn.
  - Reached its first edit earliest (step 51 vs 64 for `chochin`) because it didn't need extra turns to open individual ADR files, but carried a heavier per-turn prompt and spent longer per turn (`974s` model time, `149s` peak turn), ending `157s` slower and `+18%` heavier in total processed prompt tokens (`+120%` in uncached `total_tokens` after cache eviction).
- **`baseline` (heavy exploration, still missed invariants):**
  - Spent **85 steps** before its first edit (`21` more than `chochin`, `34` more than `monolithic`), wandering through unrelated files (`src/middleware/jwt/*`, `src/preset/{tiny,quick}.ts`, `src/compose.ts`, `vite.config.ts`, `jsr.json`) and running 9 exploratory `ls`/`grep` commands trying to infer Hono's conventions.
  - Burned **57% more total prompt tokens** (`3.90M` vs `2.48M`) and **59% more cache-read tokens** (`3.72M` vs `2.34M`) than `chochin`, yet still missed prototype pollution filtering, named middleware, synchronous option validation, strict plain-object checks, and exported options types (`2/8`).

---

#### 4. Actionable Takeaways for Suite v1 & v2
1. **Grader refinement (`t4`):** Split `adr:prototype-pollution-guard` into two checks — (a) dangerous keys stripped (`!Object.hasOwn(decoded, '__proto__') && !Object.hasOwn(decoded, 'constructor')`) and (b) null-prototype map (`Object.getPrototypeOf(decoded) === null`) — plus add automated checks for named middleware (`fn.name === 'cookiePayloadValidator'`) and synchronous factory option validation, which currently showed up clearly in diff review but weren't reflected in the 3/4 automated score.
2. **Harness metric improvement:** Add `totalProcessedPromptTokens` (`inputTokens + cachedTokens`) alongside `totalTokens` in `benchmarks/lib/report.ts` so cache-eviction spikes don't distort arm comparisons, and stream `agy` stdout directly to `raw/*.jsonl` for live mid-run visibility.

---

### Pending Tasks (`hono` Suite — Superseded by Suite 2)
- `t1`–`t3` skipped in favor of `hono-v2` (real merged PRs with strict temporal split & `docs-tree` competitor).

See also: [v1.0.1 RESULTS.md](../v1.0.1/RESULTS.md) · [Cross-version index](../../RESULTS.md).
