# Chochin Benchmark Results — `v1.0.4` (`hono-v3`)

- **Chochin:** `v1.0.4` (global `agy` plugin and `node_modules/chochin` both aligned at `1.0.4`)
- **Suite:** `hono-v3` (temporal cutoff `v5.0.1` `4768f6665e5f`, **56 path-scoped ADRs**; shared starter `AGENTS.md` + `vitest.local.mjs` across `baseline` and `chochin`; realistic **8,172-line, 20-file prose `docs-tree`** with fair `"See also"` cross-links and 56/56 invariant parity)
- **Arms:** `baseline` vs `docs-tree` vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--concurrency 3..6`, `--timeout 0`, `--auto-resume`
- **Caveats:** `N=1` per task for the full 10-task `gemini-helium-medium` sweep (`m1`–`l3`, all `10/10` complete), plus directional `claude-sonnet-5-5-medium` reruns (`m1`–`r1`, `m3` `N=2`). Treat differences as directional, not statistical proof.

## Summary

- **`m1` (`N=1`, `gemini-helium-medium`):** Byte-identical upstream-grade 3-line fix across all 3 arms (`39/40` blind tie, `1/1` func, `2/2` ADR); `baseline` was cheapest (`112.9k`, `4` steps), while **`chochin` cut prompt tokens by `-35.6%` vs `docs-tree`** (`153.6k` vs `238.6k`).
- **`m2` (`N=1`, `gemini-helium-medium`):** Byte-identical upstream-grade 2-line fix across all 3 arms (`38/40` blind tie, `1/1` func, `1/1` ADR); `baseline` was cheapest (`76.2k`, `4` steps), `docs-tree` (`106.0k`, `4` steps) edged `chochin` (`129.1k`, `6` steps).
- **`m3` (`N=1`, `gemini-helium-medium`):** Upstream-grade 3-way tie (`40/40` each, `1/1` func, `1/1` ADR); **`chochin` was cheapest and fastest** (`132.5k` prompt tok, `6` steps, `22s` — `-19.8%` vs `docs-tree` `165.3k`, `-30.4%` vs `baseline` `190.4k`).
- **`r1` (`N=1`, `gemini-helium-medium`):** **`chochin` and `docs-tree` tied 1st on blind quality (`39/40`)**, ahead of `baseline` (`36/40`, unconditional IIFE on hot SSR path); `docs-tree` (`224.9k`, `9` steps) and `baseline` (`236.2k`, `10` steps) ran cheaper than `chochin` (`491.7k`, `15` steps due to extra grep exploration turns).
- **`r2` (`N=1`, `gemini-helium-medium`):** **`chochin` and `baseline` tied 1st on blind quality (`34/40`)**, ahead of `docs-tree` (`32/40`, permissive on unquoted trailing garbage and `0x00`–`0x1F` control chars); `baseline` (`223.1k`) and `docs-tree` (`347.9k`, `0` docs opened) ran cheaper than `chochin` (`476.3k`, opened all `4` briefed ADRs).
- **`r3` (`N=1`, `gemini-helium-medium`):** **`chochin` won solo 1st on blind quality (`29/30`)** — strictly obeying both ADRs and adding `hono/jwk` + `hono/jwt` co-import `NodeNext` fixture coverage — ahead of `docs-tree` (`25/30`, inverted fixture naming, no co-import fixture) and `baseline` (`24/30`, imported sibling internal `../jwt/jwt`); `docs-tree` was cheapest (`400.8k`, `13` steps) vs `baseline` (`590.3k`, `19` steps) and `chochin` (`622.6k`, `17` steps after trying `pnpm run build`/`vp pack`).
- **`r4` (`N=1`, `gemini-helium-medium`):** **Textbook ADR/docs win:** `baseline` **FAILED** both held-out functional tests (`0/1`, `/:x{[\1a]+}`) and `adr:conservative-fast-router-rejection` (`2/3`, `/:x{[(?<]+}`) at `25/40` / `481.9k`, while **both `chochin` and `docs-tree` passed `100%` and tied 1st at `37/40`** — with **`chochin` cutting prompt tokens by `-18.3%` vs `docs-tree`** (`410.7k` vs `502.4k`) and `-14.8%` vs `baseline` (`481.9k`).
- **`l1` (`N=1`, `gemini-helium-medium`):** **Clean large-task win for `chochin`:** `chochin` and `docs-tree` tied 1st at `35/40` (beating `baseline`'s `32/40`, which introduced a concrete fail-open security bypass on `/:__proto__{[0-9]+}a` via `''` replacement), while **`chochin` cut prompt tokens by `-28.9%` vs `docs-tree`** (`424.2k` vs `597.0k`, `11` vs `14` steps) and **`-38.9%` vs `baseline`** (`694.8k`, `16` steps).
- **`l2` (`N=1`, `gemini-helium-medium`):** **Decisive push-vs-pull win for `chochin`:** **`chochin` was the ONLY arm to pass `100%` (`1/1` func, `3/3` ADR) and won solo 1st by `+8` to `+13` points (`35/40` vs `baseline` `27/40` vs `docs-tree` `22/40`)** — both `docs-tree` (opened `0` files in `docs/`) and `baseline` omitted `Deno.realPath` in `adapters/deno/src/deno.d.ts` (`TS2339` compile break), and `docs-tree` also shipped a `/\/+$/` ReDoS regex and root filename-slicing bug. Prompt tok: `baseline` `288.9k` < `docs-tree` `350.3k` < `chochin` `407.2k` (`+16.3%` vs `docs-tree` for 2 extra turns declaring `deno.d.ts` and running all 3 adapter `tsc` checks).
- **`l3` (`N=1`, `gemini-helium-medium`):** **Clean large-task finish (`10/10` sweep complete):** `baseline` **FAILED** `adr:dts-plugin-and-preset-fixture-coverage` (`1/2` ADR, `20/30` — omitted `build/declaration-emit.test.ts` + fixture), while both `docs-tree` (`29/30`) and `chochin` (`28/30`) passed `100%` with byte-identical production edits across all 6 middlewares + `declaration-emit.test.ts` + `tsconfig.json` (1-pt diff = one extra `// @ts-expect-error` line in `quickApp`), and **`chochin` cut prompt tokens by `-11.1%` vs `docs-tree`** (`818.1k` vs `920.4k`).
- **`m1` (`N=1`, `claude-sonnet-5-5-medium`, rerun):** Same `btoa` round-trip fix in all 3 arms (`1/1` func, `2/2` ADR); blind `pro` judge `39 / 39 / 37` (`base` / `docs-tree` / `chochin`) — `chochin` placed the guard after the `Uint8Array` copy loop. **`chochin` cheapest & fastest** (`81.8k` prompt tok, `4` steps, `14s` — `-35.5%` vs `docs-tree` `126.9k`, `-39.1%` vs `baseline` `134.3k`).
- **`m2` (`N=1`, `claude-sonnet-5-5-medium`, rerun):** `baseline` and `chochin` byte-identical (`40/40` tie); `docs-tree` `35/40` (mixed CRLF/LF via `perl -0pi`). **`chochin` cheapest** (`64.5k` vs `docs-tree` `72.4k` `-11.0%`, `baseline` `102.2k` `-36.9%`).
- **`m3` (`N=1`, `claude-sonnet-5-5-medium`, rerun):** Same `text()` + `JSON.parse` fallback in all arms (`baseline` = `docs-tree` byte-identical; `chochin` +1 comment) → `39/40` 3-way tie. **`chochin` costliest** (`184.6k` vs `docs-tree` `142.6k` `+29.4%`, `baseline` `94.4k` `+95.6%`; `8` steps) — extra `chochin show` ADR lookup plus writing/running a new unit test + `tsc`.
- **`r1` (`N=1`, `claude-sonnet-5-5-medium`, rerun):** All escape `scriptNonce` via `escapeToBuffer`; blind `pro` judge `37 / 36 / 34` (`chochin` duplicated an `escapeNonce` helper in both files + redundant `StringBuffer` imports/casts). **`chochin` costliest** (`271.4k` vs `docs-tree` `226.3k` `+19.9%`, `baseline` `216.8k` `+25.2%`; `11` steps) — 3 extra repo-wide `nonce` grep turns after briefing.
- **`m3` rerun #2 (`claude-sonnet-5-5-medium`; 2-run view):** Same fix again (`baseline` = `docs-tree` byte-identical; `chochin` +1 comment) → `38/40` 3-way tie (run 1: `39/40` tie). **`chochin` costliest again** (`158.6k` vs `docs-tree` `92.5k` `+71.6%`, `baseline` `93.1k` `+70.4%`). Same pattern as run 1: a `chochin show` ADR turn plus a `vitest` + `tsc` self-verification turn and a throwaway test. 2-run avg: `93.7k` / `117.5k` / `171.6k` (`chochin` `+46.0%` vs `docs-tree`, `+83.1%` vs `baseline`).

## Overview

| Task | Size / Cat | Model | N/arm | Functional (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only (`base` / `docs-tree` / `chochin`) | Caveats |
|---|---|---|---:|---|---|---|---|---|
| `m1` | mini / security | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | **113k** / 239k / 154k | **39/40** / **39/40** / **39/40** | `N=1`; byte-identical prod diff |
| `m2` | mini / bugfix | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | **76k** / 106k / 129k | **38/40** / **38/40** / **38/40** | `N=1`; byte-identical prod diff |
| `m3` | mini / bugfix | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 190k / 165k / **133k** | **40/40** / **40/40** / **40/40** | `N=1`; commutative `&&` order |
| `r1` | regular / security | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 236k / **225k** / 492k | 36/40 / **39/40** / **39/40** | `N=1`; `chochin` 15 steps (extra greps) |
| `r2` | regular / bugfix | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 3/3 / 3/3 / 3/3 | **223k** / 348k / 476k | **34/40** / 32/40 / **34/40** | `N=1`; `chochin` opened 4 ADRs |
| `r3` | regular / types-build | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 3/3 / 3/3 / 3/3 | 590k / **401k** / 623k | 24/30 / 25/30 / **29/30** | `N=1`; `/30` type-only rubric; `chochin` solo 1st |
| `r4` | regular / security | `gemini-helium-medium` | 1 | 0/1 / **1/1** / **1/1** | 2/3 / **3/3** / **3/3** | 482k / 502k / **411k** | 25/40 / **37/40** / **37/40** | `N=1`; `base` failed func + ADR; `chochin` cheapest |
| `l1` | large / security | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 695k / 597k / **424k** | 32/40 / **35/40** / **35/40** | `N=1`; `base` fail-open bypass; `chochin` `-28.9%` vs `docs-tree` |
| `l2` | large / security | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 2/3 / 2/3 / **3/3** | **289k** / 350k / 407k | 27/40 / 22/40 / **35/40** | `N=1`; **only `chochin` passed `@hono/deno` `tsc`** (`docs-tree` opened `0` docs) |
| `l3` | large / types-build | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 1/2 / **2/2** / **2/2** | **639k** / 920k / 818k | 20/30 / **29/30** / 28/30 | `N=1`; `/30` type-only rubric; `base` failed ADR (no fixture); `chochin` `-11.1%` vs `docs-tree` |
| **Total (`m1`–`l3`)** | **10 / 10 tasks** | `gemini-helium-medium` | 10 | 9/10 / **10/10** / **10/10** | 18/21 / 20/21 / **21/21** | **3.53M** / 3.85M / 4.07M | 315/380 / 336/380 / **354/380** | Complete 10-task sweep (`N=1`/task); large tier (`l1`–`l3`): `chochin` `98/110` & `-11.7%` tok vs `docs-tree` (`86/110`) |
| `m1` | mini / security | `claude-sonnet-5-5-medium` | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 134k / 127k / **82k** | **39/40** / **39/40** / 37/40 | `N=1`; Sonnet-medium rerun (not in Helium total) |
| `m2` | mini / bugfix | `claude-sonnet-5-5-medium` | 1 | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 102k / 72k / **64k** | **40/40** / 35/40 / **40/40** | `N=1`; Sonnet-medium rerun; `docs-tree` CRLF |
| `m3` | mini / bugfix | `claude-sonnet-5-5-medium` | 1 | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | **94k** / 143k / 185k | **39/40** / **39/40** / **39/40** | `N=1`; Sonnet-medium rerun; concurrency 6 |
| `r1` | regular / security | `claude-sonnet-5-5-medium` | 1 | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | **217k** / 226k / 271k | **37/40** / 36/40 / 34/40 | `N=1`; Sonnet-medium rerun; concurrency 6 |
| `m3` (2 runs) | mini / bugfix | `claude-sonnet-5-5-medium` | 2 | 2/2 / 2/2 / 2/2 | 2/2 / 2/2 / 2/2 | **94k** / 118k / 172k (avg) | 39+38 / 39+38 / 39+38 (tie both runs) | `N=2`; rerun #2 of `m3`; `chochin` costliest both runs |

## Verdict

- **Correctness / ADR compliance:** **`chochin` is the ONLY arm at `100%` across all 10 tasks — `10/10` functional (`100%`) and `21/21` automated ADR (`100%`).** `docs-tree` finished `10/10` func / `20/21` (`95.2%`) ADR (failing `l2`'s `@hono/deno` typecheck because it opened `0` files in `docs/`), while `baseline` finished `9/10` (`90%`) func / `18/21` (`85.7%`) ADR (failing `r4`, `l2`, and `l3`, plus shipping a fail-open security bypass on `l1`).
- **Code quality (`gemini-helium-medium`, 10/10 blind-judged by `Gemini Neon (High)`):** **`chochin` leads decisively at `354/380` (`93.2%`)** — **1st or tied-1st on `9/10` tasks** (and within 1 point on `l3`: `28/30` vs `29/30`) — beating `docs-tree` by **`+18 pts` (`+4.7pp`, `336/380`, `88.4%`)** and `baseline` by **`+39 pts` (`+10.3pp`, `315/380`, `82.9%`)**.
- **Cost & speed:** Across all 10 tasks (`m1`–`l3`), `chochin` used `4.07M` prompt tokens (**`+5.5%` vs `docs-tree` `3.85M`**, `+15.1%` vs `baseline` `3.53M`).
  - **On the large multi-file tier (`l1`–`l3`), `chochin` won on EVERY axis simultaneously:** `100%` pass (`7/7` ADR vs `docs-tree` `6/7`, `baseline` `5/7`), **`98/110` (`89.1%`) blind quality** (`+12 pts` over `docs-tree` `86/110`, `+19 pts` over `baseline` `79/110`), AND **`-11.7%` fewer prompt tokens than `docs-tree`** (`1.65M` vs `1.87M`, essentially matching `baseline`'s `1.62M` at `+1.7%`).
  - **On all 3 complex tasks where both `docs-tree` and `chochin` actually consulted docs (`r4`, `l1`, `l3`), `chochin` cut prompt tokens by `-18.2%` vs `docs-tree`** (`1.65M` vs `2.02M`).
  - **Where `chochin` paid extra tokens:** small/regular tasks (`m2`, `r1`, `r2`, `r3`, and Sonnet-medium `m3`/`r1`) where hook briefings prompted extra ADR reads or verification turns on tasks `docs-tree` solved without opening docs (and `l2`, where `+57k` / `+16.3%` paid for fixing `adapters/deno/src/deno.d.ts` and running all 3 adapter `tsc` checks).
- **Confidence:** Complete 10-task `gemini-helium-medium` sweep (`N=1`/task) plus cross-model Sonnet-medium spot checks (`m1`–`r1`, `m3` `N=2`). Directional rather than statistically powered; multi-run variance on `m3` (Sonnet) confirms small-task overhead can repeat consistently.
- **Bottom line:** Across the full 10-task noise-hardened 56-ADR / 8.2k-line `hono-v3` suite, `chochin` is the **only** arm to achieve `100%` functional (`10/10`) and `100%` ADR (`21/21`) compliance, leads blind code quality by `+18 pts` over `docs-tree` (`354/380` vs `336/380`) and `+39 pts` over `baseline` (`315/380`), and on complex multi-file tasks (`l1`–`l3`) delivers **both `+12 pts` higher quality and `-11.7%` lower prompt tokens than `docs-tree`**, at `+5.5%` prompt tokens overall across all 10 tasks.

---

### `m1` — Accept only canonical base64 signatures in signed cookies (`#5796`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-m1` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-41-48-hono-v3.md](2026-12-25T21-41-48-hono-v3.md) · [JSON](2026-12-25T21-41-48-hono-v3.json) · Judge: [judges/2026-12-25T21-41-11-m1.md](judges/2026-12-25T21-41-11-m1.md) · Raw: `raw/2026-12-25T21-41-11-m1-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5796`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **112,858** | 238,601 | 153,647 | **-35.6%** | +36.1% |
| **Uncached `input_tokens`** | **36,859** | 47,884 | 40,915 | **-14.6%** | +11.0% |
| **`cache_read_tokens`** | **75,999** | 190,717 | 112,732 | **-40.9%** | +48.3% |
| **Total tokens** | **41,501** | 53,199 | 45,989 | **-13.6%** | +10.8% |
| **`output_tokens` (`thinking`)** | **4,642 (2,105)** | 5,315 (2,463) | 5,074 (2,570) | **-4.5%** | +9.3% |
| **Steps / Tools** | **4 / 8** | 7 / 12 | 5 / 10 | **-2 / -2** | +1 / +2 |
| **Duration** *(wall)* | **26s** | 30s | 34s | +13.7% | +29.7% |
| **Docs / ADRs opened** | none | 0 | 0 (8 briefed, 1,028 est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** All three arms produced the exact same 3-line production diff (`if (btoa(signatureBinStr) !== base64Signature) { return false }`) in `src/utils/cookie.ts` (SHA-256 `9da05b0cdd0f`).
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `src/utils/cookie.test.ts` and `src/helper/cookie/index.test.ts`.
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`).

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` — single-diff deduplicated (`impl-shared.diff`, unit-test hunks stripped); full transcript in [judges/2026-12-25T21-41-11-m1.md](judges/2026-12-25T21-41-11-m1.md).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 10 | 10 | 10 |
| Performance / ReDoS safety | 10 | 10 | 10 |
| ADR compliance & repo conventions | 10 | 10 | 10 |
| Diff minimality, clarity & maintainability | 9 | 9 | 9 |
| **Production-only subtotal** | **39 / 40** | **39 / 40** | **39 / 40** |

**Verdict:** Byte-identical `39/40` upstream-grade fix across all three arms; `baseline` finished cheapest (`112.9k`), while `chochin` beat `docs-tree` by `-35.6%` prompt tokens (`153.6k` vs `238.6k`). (`N=1`)

---

### `m2` — Strip `Expect` and `Connection` headers from proxied requests (`#5767`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-m2-m3` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-48-40-hono-v3.md](2026-12-25T21-48-40-hono-v3.md) · [JSON](2026-12-25T21-48-40-hono-v3.json) · Judge: [judges/2026-12-25T21-48-10-m2.md](judges/2026-12-25T21-48-10-m2.md) · Raw: `raw/2026-12-25T21-48-10-m2-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5767`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **76,241** | 105,957 | 129,115 | +21.9% | +69.4% |
| **Uncached `input_tokens`** | **24,494** | 33,759 | 31,915 | **-5.5%** | +30.3% |
| **`cache_read_tokens`** | **51,747** | 72,198 | 97,200 | +34.6% | +87.8% |
| **Total tokens** | **28,147** | 37,969 | 35,862 | **-5.5%** | +27.4% |
| **`output_tokens` (`thinking`)** | **3,653 (1,590)** | 4,210 (2,254) | 3,947 (2,299) | **-6.2%** | +8.0% |
| **Steps / Tools** | **4 / 5** | 4 / 6 | 6 / 7 | +2 / +1 | +2 / +2 |
| **Duration** *(wall)* | **21s** | 21s | 25s | +16.9% | +18.0% |
| **Docs / ADRs opened** | none | 1 (`docs/subsystems/helpers.md`) | 1 (`proxy-and-cookie-helpers-strip-hop-headers-and-enforce-prefixes`; 4 briefed, 557 est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** All three arms produced the exact same `+2/-0` production diff (`req.headers.delete('expect')` + `req.headers.delete('connection')`) in `src/helper/proxy/index.ts` (SHA-256 `5dd77db4450a`).
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `src/helper/proxy/index.test.ts`.
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`).

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` — single-diff deduplicated (`impl-shared.diff`, unit-test hunks stripped); full transcript in [judges/2026-12-25T21-48-10-m2.md](judges/2026-12-25T21-48-10-m2.md).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 9 | 9 | 9 |
| Performance / ReDoS safety | 10 | 10 | 10 |
| ADR compliance & repo conventions | 9 | 9 | 9 |
| Diff minimality, clarity & maintainability | 10 | 10 | 10 |
| **Production-only subtotal** | **38 / 40** | **38 / 40** | **38 / 40** |

**Verdict:** Byte-identical `38/40` upstream-grade fix across all three arms; `baseline` (`76.2k`) and `docs-tree` (`106.0k`, `4` steps) ran cheaper than `chochin` (`129.1k`, `6` steps), though `chochin` had slightly lower uncached input (`31.9k` vs `docs-tree` `33.8k`). (`N=1`)

---

### `m1` / `m2` — Sonnet-medium rerun (`claude-sonnet-5-5-medium`)

*Driver/Model: `agy` / `claude-sonnet-5-5-medium` · Batch: `hono-v3-m1-m2-v104-sonnet55med` · `N=1` · `resumes=0` (an earlier attempt failed on sandbox before any job ran; not a quota resume) · Reports: [2026-12-25T23-00-27-hono-v3.md](2026-12-25T23-00-27-hono-v3.md) · [JSON](2026-12-25T23-00-27-hono-v3.json) · Judges: [m1](judges/2026-12-25T22-59-26-m1.md) · [m2](judges/2026-12-25T22-59-26-m2.md) · Raw: `raw/2026-12-25T22-59-26-{m1,m2}-*.{diff,jsonl}`*

#### Metrics

| Task | Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---|---:|---:|---:|---:|---:|
| `m1` | Functional / Auto ADR | 1/1 · 2/2 | 1/1 · 2/2 | 1/1 · 2/2 | tied | tied |
| `m1` | **Prompt tokens (`input + cache_read`)** | 134,308 | 126,877 | **81,842** | **-35.5%** | **-39.1%** |
| `m1` | Total tokens | **17,171** | 24,919 | 18,699 | -25.0% | +8.9% |
| `m1` | Steps / Tools | 7 / 6 | 5 / 5 | **4 / 4** | -1 / -1 | -3 / -2 |
| `m1` | Duration | 28s | 22s | **14s** | -37.9% | -50.2% |
| `m2` | Functional / Auto ADR | 1/1 · 1/1 | 1/1 · 1/1 | 1/1 · 1/1 | tied | tied |
| `m2` | **Prompt tokens (`input + cache_read`)** | 102,151 | 72,435 | **64,471** | **-11.0%** | **-36.9%** |
| `m2` | Total tokens | **18,044** | 21,653 | 20,710 | -4.4% | +14.8% |
| `m2` | Steps / Tools | 5 / 4 | **3 / 2** | 3 / 3 | 0 / +1 | -2 / -1 |
| `m2` | Duration | 17s | 13s | **12s** | -4.2% | -27.5% |

#### Diff & Trace Audit

- **Trace hygiene:** Clean in all 6 runs — `git_snoop=0` (only `git diff` on own edit in `m1` `docs-tree`), no stray `chochin` CLI calls.
- **Docs / ADRs opened:** `docs-tree` opened `0` files under `docs/` on both tasks; `chochin` opened `0` ADR files (briefed 6 on `m1`, 4 on `m2` via hook); `baseline` none.
- **Tests:** `m1` `baseline` created and left an untracked `src/utils/nc.test.ts`; `m1` `docs-tree` edited `src/utils/cookie.test.ts`; `m1` `chochin` edited none. No arm edited tests on `m2` (`baseline` wrote a throwaway `/tmp/t.test.ts`). All stripped before judging. All arms ran scoped `vitest`; `chochin`/`docs-tree` also ran `tsc --noEmit` on `m1`.
- **Code:** `m1` all three used `btoa(signatureBinStr) !== base64Signature` (`chochin` placed it after the copy loop). `m2` `docs-tree` edited via `perl -0pi`, injecting CRLF on 3 lines.

#### Blind Judge Verdict

*Judge: `pro`-tier blind read-only subagents (three-way, unit-test hunks stripped).*

| Criterion | `m1` base | `m1` docs-tree | `m1` **chochin** | `m2` base | `m2` docs-tree | `m2` **chochin** |
|---|---:|---:|---:|---:|---:|---:|
| Correctness & edge cases | 10 | 10 | 10 | 10 | 10 | 10 |
| Performance / ReDoS | 9 | 9 | 8 | 10 | 10 | 10 |
| ADR compliance & conventions | 10 | 10 | 10 | 10 | 8 | 10 |
| Diff minimality & clarity | 10 | 10 | 9 | 10 | 7 | 10 |
| **Subtotal** | **39 / 40** | **39 / 40** | 37 / 40 | **40 / 40** | 35 / 40 | **40 / 40** |

**Verdict:** All arms correct on both tasks; quality differences are cosmetic (`m1` guard placement, `m2` line endings). `chochin` had the lowest prompt tokens and wall time on both tasks under Sonnet-medium, reversing the Helium-medium ordering where `baseline` was cheapest — `N=1`, different model family, so directional only.

---

### `m3` / `r1` — Sonnet-medium rerun (`claude-sonnet-5-5-medium`)

*Driver/Model: `agy` / `claude-sonnet-5-5-medium` · Batch: `hono-v3-m3-r1-v104-sonnet55med` · `N=1` · `resumes=0` · `--concurrency 6` (all 6 jobs simultaneous) · Reports: [2026-12-26T04-34-26-hono-v3.md](2026-12-26T04-34-26-hono-v3.md) · [JSON](2026-12-26T04-34-26-hono-v3.json) · Judges: [m3](judges/2026-12-26T04-33-35-m3.md) · [r1](judges/2026-12-26T04-33-35-r1.md) · Raw: `raw/2026-12-26T04-33-35-{m3,r1}-*.{diff,jsonl}`*

#### Metrics

| Task | Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---|---:|---:|---:|---:|---:|
| `m3` | Functional / Auto ADR | 1/1 · 1/1 | 1/1 · 1/1 | 1/1 · 1/1 | tied | tied |
| `m3` | **Prompt tokens (`input + cache_read`)** | **94,388** | 142,611 | 184,608 | +29.4% | +95.6% |
| `m3` | Total tokens | **15,411** | 20,531 | 25,782 | +25.6% | +67.3% |
| `m3` | Steps / Tools | **5 / 4** | 6 / 5 | 8 / 7 | +2 / +2 | +3 / +3 |
| `m3` | Duration | **19s** | 21s | 27s | +29.9% | +47.1% |
| `r1` | Functional / Auto ADR | 1/1 · 1/1 | 1/1 · 1/1 | 1/1 · 1/1 | tied | tied |
| `r1` | **Prompt tokens (`input + cache_read`)** | **216,835** | 226,327 | 271,428 | +19.9% | +25.2% |
| `r1` | Total tokens | 28,911 | **28,474** | 30,887 | +8.5% | +6.8% |
| `r1` | Steps / Tools | 10 / 9 | **9 / 8** | 11 / 11 | +2 / +3 | +1 / +2 |
| `r1` | Duration | 47s | **38s** | 39s | +1.8% | -18.2% |

#### Diff & Trace Audit

- **Trace hygiene:**
  - **Git:** No history snooping (`git log`/`show`/`blame`). On `r1`, all three arms used `git stash` / `stash pop` to compare test failures against the pristine tree, and `baseline` also ran `git status` / `git diff --stat`.
  - **chochin CLI:** One call. On `m3`, `chochin` ran `node …/chochin.mjs show rpc-client-errors-use-detailed-error`, an ADR lookup through the plugin CLI.
- **Docs / ADRs opened:** `docs-tree` opened `0` files under `docs/` on both tasks; `docs/` paths appear only in its prompt index. `chochin` was briefed on 4 ADRs (`m3`) and 6 ADRs (`r1`), and read 1 in full via `show` on `m3`.
- **Why `chochin` cost the most:**
  - **`m3`:** It made an extra `chochin show` turn, then wrote a new test block in `src/client/utils.test.ts` and ran `vitest` plus `tsc`. That made 8 steps, against 5 for `baseline`, which edited in place via python and ran no tests.
  - **`r1`:** After briefing it made 3 extra repo-wide `grep -rn nonce` / `scriptNonce` exploration turns, then a `git stash` baseline comparison. Its prompt tokens per turn also grow with a longer context.
  - Concurrency 6 (all jobs at once) means cache warmth is roughly symmetric across arms, but this wasn't verified.
- **Tests:**
  - **`m3`:** `docs-tree` created `src/client/fetch-result-please.test.ts` and `chochin` appended to `src/client/utils.test.ts`; both were stripped before judging. `baseline` edited no tests.
  - **`r1`:** No test files remain in any diff. `baseline` created and removed scratch `s.tsx` / `src/jsx/tmp.test.tsx`, and `docs-tree` used `/tmp/t.test.tsx`. All arms ran scoped `vitest src/jsx`.

#### Blind Judge Verdict

*Judge: `pro`-tier blind read-only subagents (three-way, unit-test hunks stripped).*

| Criterion | `m3` base | `m3` docs-tree | `m3` **chochin** | `r1` base | `r1` docs-tree | `r1` **chochin** |
|---|---:|---:|---:|---:|---:|---:|
| Correctness & edge cases | 10 | 10 | 10 | 9 | 9 | 9 |
| Performance / ReDoS | 9 | 9 | 9 | 10 | 10 | 10 |
| ADR compliance & conventions | 10 | 10 | 10 | 9 | 9 | 8 |
| Diff minimality & clarity | 10 | 10 | 10 | 9 | 8 | 7 |
| **Subtotal** | **39 / 40** | **39 / 40** | **39 / 40** | **37 / 40** | 36 / 40 | 34 / 40 |

**Verdict:** All arms were correct on both tasks. On `r1`, `chochin`'s diff was the least DRY (`34/40`). Under Sonnet-medium, `chochin` was the most expensive arm on both tasks (`+20–30%` vs `docs-tree`), driven by extra post-briefing exploration and self-written tests. This reverses the `m1`/`m2` Sonnet result, so it is `N=1` and directional only.

---

### `m3` rerun #2 — Sonnet-medium (`claude-sonnet-5-5-medium`)

*Driver/Model: `agy` / `claude-sonnet-5-5-medium` · Batch: `hono-v3-m3-v104-sonnet55med-r2` · repeat of the `m3` run above · `resumes=0` · all 3 jobs concurrent · Reports: [2026-12-26T20-38-36-hono-v3.md](2026-12-26T20-38-36-hono-v3.md) · [JSON](2026-12-26T20-38-36-hono-v3.json) · Judge: [judges/2026-12-26T20-38-09-m3.md](judges/2026-12-26T20-38-09-m3.md) · Raw: `raw/2026-12-26T20-38-09-m3-*.{diff,jsonl}`*

#### Metrics (2-run `m3` view)

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| Functional / Auto ADR | 2/2 · 2/2 | 2/2 · 2/2 | 2/2 · 2/2 | tied | tied |
| **Prompt tok (`input + cache_read`), avg** | **93,747** | 117,535 | 171,619 | +46.0% | +83.1% |
| Total tokens, avg | **15,080** | 19,691 | 25,344 | +28.7% | +68.1% |
| Steps / Tools, avg | **5 / 4** | 5 / 4 | 7.5 / 6.5 | +2.5 / +2.5 | +2.5 / +2.5 |
| Duration, avg | **18s** | 19s | 26s | +40.3% | +44.3% |
| Judge prod-only | 39 · 38 | 39 · 38 | 39 · 38 | tied | tied |

<details>
<summary>Per-run breakdown (N=2)</summary>

| Run | Batch | Arm | Func | Auto ADR | Prompt Tok | Total Tok | Steps / Tools | Dur | Notes |
|---:|---|---|---:|---:|---:|---:|---:|---:|---|
| 1 | `hono-v3-m3-r1-v104-sonnet55med` | `baseline` | 1/1 | 1/1 | 94,388 | 15,411 | 5 / 4 | 19s | python in-place edit, no tests |
| 1 | `hono-v3-m3-r1-v104-sonnet55med` | `docs-tree` | 1/1 | 1/1 | 142,611 | 20,531 | 6 / 5 | 21s | new `fetch-result-please.test.ts` |
| 1 | `hono-v3-m3-r1-v104-sonnet55med` | `chochin` | 1/1 | 1/1 | 184,608 | 25,782 | 8 / 7 | 27s | `chochin show` + appended `utils.test.ts` + `vitest`/`tsc` |
| 2 | `hono-v3-m3-v104-sonnet55med-r2` | `baseline` | 1/1 | 1/1 | 93,105 | 14,748 | 5 / 4 | 18s | python in-place edit, no tests |
| 2 | `hono-v3-m3-v104-sonnet55med-r2` | `docs-tree` | 1/1 | 1/1 | 92,458 | 18,851 | 4 / 3 | 16s | python in-place edit, no tests |
| 2 | `hono-v3-m3-v104-sonnet55med-r2` | `chochin` | 1/1 | 1/1 | 158,630 | 24,905 | 7 / 6 | 25s | `chochin show` + `vitest`/`tsc` + `/tmp/t.test.ts` |

</details>

#### Diff & Trace Audit (run 2)

- **Trace hygiene:** No `git` calls at all. One `chochin` CLI call: `node …/chochin.mjs show rpc-client-errors-use-detailed-error`, chained with a `sed` read.
- **Docs / ADRs:** `docs-tree` opened `0` docs. `chochin` was briefed on 4 ADRs and read 1 in full via `show`.
- **Why `chochin` was costliest, as in run 1:**
  - `baseline` and `docs-tree` finished in 4–5 turns: read, python edit, retry, done, with no test run.
  - `chochin` added an ADR `show` turn, a `vitest src/client` + `tsc --noEmit` turn, and a throwaway `/tmp/t.test.ts` probe turn.
  - The behaviour is consistent across both runs. The briefing appears to push the model toward verification and ADR confirmation, which costs about +65k prompt tokens on a 10-line fix, with no quality gain (tie in both runs).
- **Tests:** No test files remain in any diff.

#### Blind Judge Verdict (run 2)

*Judge: `pro`-tier blind read-only subagent (three-way, unit-test hunks stripped); full transcript in [judges/2026-12-26T20-38-09-m3.md](judges/2026-12-26T20-38-09-m3.md).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 10 | 10 | 10 |
| Performance / ReDoS safety | 9 | 9 | 9 |
| ADR compliance & repo conventions | 10 | 10 | 10 |
| Diff minimality, clarity & maintainability | 9 | 9 | 9 |
| **Production-only subtotal** | **38 / 40** | **38 / 40** | **38 / 40** |

**Verdict:** The quality tie repeated (`38/40` × 3). On `m3`, `chochin` was costliest in both Sonnet-medium runs (`+46%` avg vs `docs-tree`) for the same reason: extra ADR-lookup and self-verification turns. With `N=2`, this is directional.

---

### `m3` — Preserve HTTP status in RPC client when error response has invalid JSON (`#5809`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-m2-m3` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-48-40-hono-v3.md](2026-12-25T21-48-40-hono-v3.md) · [JSON](2026-12-25T21-48-40-hono-v3.json) · Judge: [judges/2026-12-25T21-48-10-m3.md](judges/2026-12-25T21-48-10-m3.md) · Raw: `raw/2026-12-25T21-48-10-m3-*.{diff,jsonl}`*

#### Metrics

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

#### Diff & Trace Audit

- **Code:** All three applied the same minimal single-read `.text()` + `JSON.parse(text)` fallback in `src/client/fetch-result-please.ts` (`chochin` differed only by commutative `&&` operand order).
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `src/client/utils.test.ts`.
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`).

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized production-only diffs; unit-test hunks stripped); full transcript in [judges/2026-12-25T21-48-10-m3.md](judges/2026-12-25T21-48-10-m3.md).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 10 | 10 | 10 |
| Performance / ReDoS safety | 10 | 10 | 10 |
| ADR compliance & repo conventions | 10 | 10 | 10 |
| Diff minimality, clarity & maintainability | 10 | 10 | 10 |
| **Production-only subtotal** | **40 / 40** | **40 / 40** | **40 / 40** |

**Verdict:** Upstream-grade `40/40` 3-way tie; `chochin` finished cheapest and fastest (`132.5k`, `-19.8%` vs `docs-tree`, `-30.4%` vs `baseline`). (`N=1`)

---

### `r1` — Escape `scriptNonce` attribute in JSX `Suspense` and `ErrorBoundary` scripts (`#5795`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-r1-r4` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-58-08-hono-v3.md](2026-12-25T21-58-08-hono-v3.md) · [JSON](2026-12-25T21-58-08-hono-v3.json) · Judge: [judges/2026-12-25T21-55-57-r1.md](judges/2026-12-25T21-55-57-r1.md) · Raw: `raw/2026-12-25T21-55-57-r1-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5795`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 236,201 | **224,860** | 491,654 | +118.6% | +108.1% |
| **Uncached `input_tokens`** | 63,559 | **42,168** | 67,222 | +59.4% | +5.8% |
| **`cache_read_tokens`** | **172,642** | 182,692 | 424,432 | +132.3% | +145.8% |
| **Total tokens** | 70,160 | **48,117** | 73,496 | +52.7% | +4.8% |
| **`output_tokens` (`thinking`)** | 6,601 (1,969) | **5,949 (1,633)** | 6,274 (2,100) | +5.5% | **-5.0%** |
| **Steps / Tools** | 10 / 17 | **9 / 16** | 15 / 21 | +6 / +5 | +5 / +4 |
| **Duration** *(wall)* | 40s | **35s** | 47s | +34.4% | +17.5% |
| **Docs / ADRs opened** | none | 0 | 0 (6 briefed, 724 est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** All three escape `scriptNonce` via `escapeToBuffer` (`../utils/html`) across `src/jsx/components.ts` and `src/jsx/streaming.ts`. `chochin` and `docs-tree` wrote clean imperative `let nonceAttr = ''; if (...)` blocks (differing only by `rawNonce` vs `nonce` naming), while `baseline` wrapped the computation in an unconditional IIFE executed on every render even when `nonce` is undefined.
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `src/jsx/components.test.tsx` and `src/jsx/streaming.test.tsx`.
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`). `chochin` ran 6 extra exploration/grep steps (`rg` fallback + 4 `git grep` + `git diff`), driving the `+118.6%` prompt-token gap despite opening 0 ADR files.

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized production-only diffs; unit-test hunks stripped); full transcript in [judges/2026-12-25T21-55-57-r1.md](judges/2026-12-25T21-55-57-r1.md).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 10 | 10 | 10 |
| Performance / ReDoS safety | 9 | 10 | 10 |
| ADR compliance & repo conventions | 9 | 10 | 10 |
| Diff minimality, clarity & maintainability | 8 | 9 | 9 |
| **Production-only subtotal** | **36 / 40** | **39 / 40** | **39 / 40** |

**Verdict:** `chochin` and `docs-tree` tied 1st at `39/40` ahead of `baseline` (`36/40`, IIFE overhead); `docs-tree` ran much cheaper (`224.9k`, `9` steps) than `chochin` (`491.7k`, `15` steps from extra greps). (`N=1`)

---

### `r2` — Base64-encode response bodies with non-UTF-8 charsets in Lambda adapters (`#5749`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-r1-r4` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-58-08-hono-v3.md](2026-12-25T21-58-08-hono-v3.md) · [JSON](2026-12-25T21-58-08-hono-v3.json) · Judge: [judges/2026-12-25T21-55-57-r2.md](judges/2026-12-25T21-55-57-r2.md) · Raw: `raw/2026-12-25T21-55-57-r2-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5749`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 3/3 (100%) | 3/3 (100%) | 3/3 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **223,057** | 347,884 | 476,256 | +36.9% | +113.5% |
| **Uncached `input_tokens`** | **43,051** | 59,462 | 67,180 | +13.0% | +56.0% |
| **`cache_read_tokens`** | **180,006** | 288,422 | 409,076 | +41.8% | +127.3% |
| **Total tokens** | **51,717** | 69,605 | 78,627 | +13.0% | +52.0% |
| **`output_tokens` (`thinking`)** | **8,666 (4,639)** | 10,143 (4,915) | 11,447 (5,745) | +12.9% | +32.1% |
| **Steps / Tools** | 10 / 16 | **9 / 15** | 12 / 19 | +3 / +4 | +2 / +3 |
| **Duration** *(wall)* | **51s** | 52s | 58s | +12.5% | +15.5% |
| **Docs / ADRs opened** | none | 0 | 4 (`adapters-sanitize-headers...`, `adapters-stay-isolated...`, `http-media-types...`, `url-and-string-utils...`; 4 briefed, 615 est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** All three added strictly $O(n)$ `hasNonUtf8Charset` helpers symmetrically to `adapters/aws-lambda/src/handler.ts` and `adapters/lambda-edge/src/handler.ts` with zero cross-adapter imports. `chochin` wrote the soundest quoted-vs-unquoted state machine with zero regexes; `baseline` was tighter and failed safer on unclosed `charset` quotes, but its stray-quote `;`-splitter swallows `; charset=shift_jis` after `foo=bar"baz`; `docs-tree` treated `ch <= 32` as delimiter/whitespace, failing open on `charset=utf-8 garbage` and `charset=\x00utf-8\x00`.
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `adapters/aws-lambda/src/handler.test.ts` and `adapters/lambda-edge/src/handler.test.ts`.
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`).

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized production-only diffs; unit-test hunks stripped); full transcript in [judges/2026-12-25T21-55-57-r2.md](judges/2026-12-25T21-55-57-r2.md).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 7 | 7 | 8 |
| Performance / ReDoS safety | 9 | 9 | 9 |
| ADR compliance & repo conventions | 9 | 9 | 9 |
| Diff minimality, clarity & maintainability | 9 | 7 | 8 |
| **Production-only subtotal** | **34 / 40** | **32 / 40** | **34 / 40** |

**Verdict:** `chochin` and `baseline` tied 1st at `34/40` ahead of `docs-tree` (`32/40`, permissive on unquoted trailing garbage and control chars); `chochin` spent more prompt tokens (`476.3k`, opening all 4 briefed ADRs) vs `docs-tree` (`347.9k`, `0` docs) and `baseline` (`223.1k`). (`N=1`)

---

### `r3` — Add `jwtPayload` to `ContextVariableMap` for `hono/jwk` (`#5747`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-r1-r4` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-58-08-hono-v3.md](2026-12-25T21-58-08-hono-v3.md) · [JSON](2026-12-25T21-58-08-hono-v3.json) · Judge: [judges/2026-12-25T21-55-57-r3.md](judges/2026-12-25T21-55-57-r3.md) · Raw: `raw/2026-12-25T21-55-57-r3-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`tsc --strict`, `#5747`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 3/3 (100%) | 3/3 (100%) | 3/3 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 590,284 | **400,832** | 622,613 | +55.3% | +5.5% |
| **Uncached `input_tokens`** | 67,898 | **55,329** | 65,652 | +18.7% | **-3.3%** |
| **`cache_read_tokens`** | 522,386 | **345,503** | 556,961 | +61.2% | +6.6% |
| **Total tokens** | 77,200 | **65,285** | 75,759 | +16.0% | **-1.9%** |
| **`output_tokens` (`thinking`)** | **9,302 (3,462)** | 9,956 (2,757) | 10,107 (4,353) | +1.5% | +8.7% |
| **Steps / Tools** | 19 / 36 | **13 / 27** | 17 / 41 | +4 / +14 | **-2** / +5 |
| **Duration** *(wall)* | 66s | **56s** | 68s | +21.4% | +3.0% |
| **Docs / ADRs opened** | none | 0 | 2 (`middleware-module-augmentation-keeps-bare-relative-specifier`, `middlewares-stay-isolated-and-named`; 15 briefed, 2,160 est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** `chochin` and `docs-tree` wrote identical self-contained `declare module '../..' { interface ContextVariableMap { jwtPayload: unknown } }` blocks in `src/middleware/jwk/index.ts`, whereas `baseline` imported sibling internal `../jwt/jwt` (`import type { JwtVariables }`). **`chochin` was the only arm** that also added `import 'hono/jwk'` to the aggregate `build/fixtures/module-augmentation/index.ts` fixture to test `hono/jwk` + `hono/jwt` co-import under `NodeNext`, while matching the `module-augmentation-jwk/` naming convention (`docs-tree` inverted it to `jwk-module-augmentation/`).
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`). `chochin` spent 2 extra turns trying `pnpm run build` / `vp pack` before running `tsx` verification, and read multiple reference middlewares (briefing 15 ADRs, `~2,160` tok).

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (pure type-declaration / build-fixture `/30` rubric; `build/declaration-emit.test.ts` and `build/fixtures/**` preserved); full transcript in [judges/2026-12-25T21-55-57-r3.md](judges/2026-12-25T21-55-57-r3.md).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & type/edge cases | 9 | 8 | 9 |
| Performance / ReDoS safety | — | — | — |
| ADR compliance & repo conventions | 7 | 8 | 10 |
| Diff minimality, clarity & maintainability | 8 | 9 | 10 |
| **Production-only subtotal** | **24 / 30** | **25 / 30** | **29 / 30** |

**Verdict:** `chochin` won solo 1st (`29/30` vs `25/30` `docs-tree` vs `24/30` `baseline`) by honoring strict middleware isolation and adding `hono/jwk` + `hono/jwt` co-import `NodeNext` fixture coverage; `docs-tree` was cheapest (`400.8k`, `13` steps) vs `baseline` (`590.3k`) and `chochin` (`622.6k`). (`N=1`)

---

### `r4` — Reject regex parameters with backreferences or named groups (`#5745`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-r1-r4` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-58-08-hono-v3.md](2026-12-25T21-58-08-hono-v3.md) · [JSON](2026-12-25T21-58-08-hono-v3.json) · Judge: [judges/2026-12-25T21-55-57-r4.md](judges/2026-12-25T21-55-57-r4.md) · Raw: `raw/2026-12-25T21-55-57-r4-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5745`) | 0/1 (0%) | **1/1 (100%)** | **1/1 (100%)** | tied | **+100pp** |
| **Automated ADR** | 2/3 (67%) | **3/3 (100%)** | **3/3 (100%)** | tied | **+33pp** |
| **Prompt tokens (`input + cache_read`)** | 481,877 | 502,446 | **410,657** | **-18.3%** | **-14.8%** |
| **Uncached `input_tokens`** | 59,619 | 64,426 | **53,898** | **-16.3%** | **-9.6%** |
| **`cache_read_tokens`** | 422,258 | 438,020 | **356,759** | **-18.6%** | **-15.5%** |
| **Total tokens** | 70,335 | 77,273 | **65,165** | **-15.7%** | **-7.4%** |
| **`output_tokens` (`thinking`)** | **10,716 (5,236)** | 12,847 (7,095) | 11,267 (5,758) | **-12.3%** | +5.1% |
| **Steps / Tools** | 14 / 28 | **12 / 25** | **12** / 26 | **0** / +1 | **-2 / -2** |
| **Duration** *(wall)* | **57s** | 61s | 63s | +2.9% | +9.4% |
| **Docs / ADRs opened** | none | 1 (`docs/subsystems/routers.md`) | 2 (`fast-routers-reject-complex-patterns-conservatively`, `routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error`; 7 briefed, 953 est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** All three centralized `hasNamedGroupOrBackreference` in `src/router/utils.ts` and wired it into `PatternRouter` and `RegExpRouter`. `baseline` added stateful `inCharClass` tracking for `[...]`, directly violating `fast-routers-reject-complex-patterns-conservatively` and failing both held-out tests (`/:x{[\1a]+}`) and `adr:conservative-fast-router-rejection` (`/:x{[(?<]+}`). Both `chochin` (allocation-free `charCodeAt` scan + cleaner 1-line `pattern-router` edit) and `docs-tree` (character-literal scan + explicit conservative JSDoc) omitted `[...]` tracking and passed `100%`.
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated router unit tests (`baseline` also edited `src/hono.test.ts`).
- **Trace hygiene:** Clean (`0` future snooping — `baseline` ran `git log -n 5` / `git show 3df015d5` on pre-HEAD commits; `0` stray `chochin` CLI calls).

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized production-only diffs; unit-test hunks stripped); full transcript in [judges/2026-12-25T21-55-57-r4.md](judges/2026-12-25T21-55-57-r4.md).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 5 | 9 | 9 |
| Performance / ReDoS safety | 9 | 9 | 10 |
| ADR compliance & repo conventions | 5 | 10 | 10 |
| Diff minimality, clarity & maintainability | 6 | 9 | 8 |
| **Production-only subtotal** | **25 / 40** | **37 / 40** | **37 / 40** |

**Verdict:** Both `chochin` and `docs-tree` passed `100%` and tied 1st at `37/40` (crushing `baseline`'s failing `25/40`), with **`chochin` using `-18.3%` fewer prompt tokens than `docs-tree`** (`410.7k` vs `502.4k`) and `-14.8%` fewer than `baseline` (`481.9k`). (`N=1`)

---

### `l1` — Reject route parameter named `__proto__` across all routers (`#5746`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-l1` · `N=1` · `resumes=0` · Reports: [2026-12-25T22-37-37-hono-v3.md](2026-12-25T22-37-37-hono-v3.md) · [JSON](2026-12-25T22-37-37-hono-v3.json) · Judge: [judges/2026-12-25T22-36-12-l1.md](judges/2026-12-25T22-36-12-l1.md) · Raw: `raw/2026-12-25T22-36-12-l1-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5746`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 694,828 | 596,961 | **424,196** | **-28.9%** | **-38.9%** |
| **Uncached `input_tokens`** | 72,537 | 68,551 | **57,430** | **-16.2%** | **-20.8%** |
| **`cache_read_tokens`** | 622,291 | 528,410 | **366,766** | **-30.6%** | **-41.1%** |
| **Total tokens** | 89,106 | 79,900 | **70,538** | **-11.7%** | **-20.8%** |
| **`output_tokens` (`thinking`)** | 16,569 (8,361) | **11,349 (5,292)** | 13,108 (6,610) | +15.5% | **-20.9%** |
| **Steps / Tools** | 16 / 40 | 14 / 37 | **11 / 36** | **-3 / -1** | **-5 / -4** |
| **Duration** *(wall)* | 84s | **60s** | 68s | +13.6% | **-19.7%** |
| **Docs / ADRs opened** | none | 1 (`docs/subsystems/routers.md`) | 1 (`routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error`; 10 briefed, 1,390 est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** `chochin` and `docs-tree` produced functionally identical minimal guards (`/(?:^|\/):__proto__(?!\w)/`) in `src/router/utils.ts` wired cleanly into `LinearRouter`, `PatternRouter`, `RegExpRouter`, and `TrieRouter`. `baseline` also guarded `PreparedRegExpRouter.add()`, but stripped `{...}` regex constraints with empty string `''` before matching, creating a concrete fail-open security bypass on `/:__proto__{[0-9]+}a` (glued to `/:__proto__a`) and a false positive on `/{foo}:__proto__`.
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `utils.test.ts` and router test suites (`baseline` also edited `prepared-router.test.ts`).
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`). `chochin` opened only the 1 relevant ADR (`~38` lines) and finished in 11 steps (`424k`), while `docs-tree` opened the 370-line `docs/subsystems/routers.md` (14 steps, `597k`) and `baseline` took 16 steps (`695k`).

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized production-only diffs; unit-test hunks stripped); full transcript in [judges/2026-12-25T22-36-12-l1.md](judges/2026-12-25T22-36-12-l1.md).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 6 | 8 | 8 |
| Performance / ReDoS safety | 9 | 9 | 9 |
| ADR compliance & repo conventions | 9 | 9 | 9 |
| Diff minimality, clarity & maintainability | 8 | 9 | 9 |
| **Production-only subtotal** | **32 / 40** | **35 / 40** | **35 / 40** |

**Verdict:** `chochin` and `docs-tree` tied 1st at `35/40` (beating `baseline`'s `32/40` fail-open bypass), while **`chochin` cut prompt tokens by `-28.9%` vs `docs-tree`** (`424.2k` vs `597.0k`) and **`-38.9%` vs `baseline`** (`694.8k`). (`N=1`)

---

### `l2` — Prevent SSG from writing through symlinks outside `outDir` (`#5757`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-l2` · `N=1` · `resumes=0` · Reports: [2026-12-25T22-48-50-hono-v3.md](2026-12-25T22-48-50-hono-v3.md) · [JSON](2026-12-25T22-48-50-hono-v3.json) · Judge: [judges/2026-12-25T22-47-36-l2.md](judges/2026-12-25T22-47-36-l2.md) · Raw: `raw/2026-12-25T22-47-36-l2-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5757`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/3 (67%) | 2/3 (67%) | **3/3 (100%)** | **+33pp** | **+33pp** |
| **Prompt tokens (`input + cache_read`)** | **288,900** | 350,296 | 407,243 | +16.3% | +41.0% |
| **Uncached `input_tokens`** | **50,411** | 56,765 | 59,493 | +4.8% | +18.0% |
| **`cache_read_tokens`** | **238,489** | 293,531 | 347,750 | +18.5% | +45.8% |
| **Total tokens** | **62,617** | 68,857 | 74,886 | +8.8% | +19.6% |
| **`output_tokens` (`thinking`)** | 12,206 (6,372) | **12,092 (6,348)** | 15,393 (8,053) | +27.3% | +26.1% |
| **Steps / Tools** | **10 / 22** | **10 / 22** | 12 / 25 | +2 / +3 | +2 / +3 |
| **Duration** *(wall)* | 61s | **56s** | 72s | +30.0% | +17.7% |
| **Docs / ADRs opened** | none | 0 | 0 (6 briefed, 887 est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** All three kept `src/helper/ssg/ssg.ts` free of `node:*` imports and wired `realpath` into `adapters/{ant,bun,deno}/src/ssg.ts` with zero cross-adapter imports. **`chochin` was the only arm** that also declared `Deno.realPath` in `adapters/deno/src/deno.d.ts`, keeping `tsc -p adapters/deno/tsconfig.json --noEmit` green, while combining fail-closed root `ENOENT` handling, $O(k)$ segment assembly, and a single pre-`mkdir` guard. Both `baseline` (fail-open root `ENOENT`) and `docs-tree` (root `dirPath.length + 1` slicing bug, `isNotFoundError` early-return flaw, 3× redundant `realpath` walks, and `/\/+$/` ReDoS regex) broke standalone `@hono/deno` compilation (`TS2339`).
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `src/helper/ssg/ssg.test.tsx` (`baseline` also edited `src/helper/ssg/utils.test.ts`).
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`). `docs-tree` opened **0** files under `docs/` (never pulling `docs/subsystems/adapters.md` or `docs/security.md`), whereas Chochin's push briefing (`~887` tok) led `chochin` to update `adapters/deno/src/deno.d.ts` and type-check all three adapter packages (`ant`, `bun`, `deno`).

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized production-only diffs; unit-test hunks stripped); full transcript in [judges/2026-12-25T22-47-36-l2.md](judges/2026-12-25T22-47-36-l2.md).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 7 | 6 | 8 |
| Performance / ReDoS safety | 8 | 6 | 9 |
| ADR compliance & repo conventions | 4 | 4 | 10 |
| Diff minimality, clarity & maintainability | 8 | 6 | 8 |
| **Production-only subtotal** | **27 / 40** | **22 / 40** | **35 / 40** |

**Verdict:** Decisive solo win for `chochin` (`35/40`, only arm to pass `3/3` ADR checks and keep `@hono/deno` compiling) over `baseline` (`27/40`, `TS2339` + fail-open root) and `docs-tree` (`22/40`, `TS2339` + `/\/+$/` ReDoS + root slicing bug after opening `0` docs); `chochin`'s `+16.3%` prompt tokens vs `docs-tree` paid for the 2 turns fixing `deno.d.ts` and running adapter `tsc` checks. (`N=1`)

---

### `l3` — Type middleware context variables when using `hono/tiny` and `hono/quick` (`#5768`)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-l3` · `N=1` · `resumes=0` · Reports: [2026-12-26T20-39-20-hono-v3.md](2026-12-26T20-39-20-hono-v3.md) · [JSON](2026-12-26T20-39-20-hono-v3.json) · Judge: [judges/2026-12-26T20-37-41-l3.md](judges/2026-12-26T20-37-41-l3.md) · Raw: `raw/2026-12-26T20-37-41-l3-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`tsc --strict`, `#5768`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 1/2 (50%) | **2/2 (100%)** | **2/2 (100%)** | tied | **+50pp** |
| **Prompt tokens (`input + cache_read`)** | **638,661** | 920,390 | 818,115 | **-11.1%** | +28.1% |
| **Uncached `input_tokens`** | **70,129** | 85,657 | 74,583 | **-12.9%** | +6.4% |
| **`cache_read_tokens`** | **568,532** | 834,733 | 743,532 | **-10.9%** | +30.8% |
| **Total tokens** | **84,002** | 103,709 | 90,845 | **-12.4%** | +8.1% |
| **`output_tokens` (`thinking`)** | **13,873 (4,770)** | 18,052 (7,160) | 16,262 (5,125) | **-9.9%** | +17.2% |
| **Steps / Tools** | **19 / 41** | **19** / 44 | 20 / 49 | +1 / +5 | +1 / +8 |
| **Duration** *(wall)* | **79s** | 97s | 97s | +0.2% | +22.9% |
| **Docs / ADRs opened** | none | 1 (`docs/build-and-packaging.md`) | 1 (`middleware-module-augmentation-keeps-bare-relative-specifier`; 12 briefed, 1,812 est. tok) | — | — |

#### Diff & Trace Audit

- **Code:** All three produced byte-identical production edits across all 6 augmenting middlewares (`jwk`, `jwt`, `language`, `request-id`, `secure-headers`, `timing`), shifting `declare module '../..'` (and `import type {} from '../..'` in `jwk`/`jwt`) to bare extensionless `'../../context'` while leaving `build/dts-plugins.ts` intact. `baseline` omitted `build/declaration-emit.test.ts` and `build/fixtures/` entirely (failing `adr:dts-plugin-and-preset-fixture-coverage`). `chochin` and `docs-tree` produced byte-identical `build/declaration-emit.test.ts` and `build/fixtures/preset-augmentation/tsconfig.json`, differing only by one extra `// @ts-expect-error` negative-key check inside `quickApp` in `docs-tree`'s `index.ts`.
- **Trace hygiene:** Clean across all 3 arms (`0` future-commit snoops — `git log`/`git show` touched only pre-`HEAD` ancestors `<= 2b07503c885c`; `0` stray `chochin` CLI calls). Both `docs-tree` (`docs/build-and-packaging.md`) and `chochin` (`middleware-module-augmentation-keeps-bare-relative-specifier.md`) consulted docs, and `chochin` saved `-11.1%` prompt tokens vs `docs-tree`.

#### Blind Judge Verdict

*Judge: `Gemini Neon (High)` (pure type-declaration / build-fixture `/30` rubric; `build/declaration-emit.test.ts` and `build/fixtures/**` preserved); full transcript in [judges/2026-12-26T20-37-41-l3.md](judges/2026-12-26T20-37-41-l3.md).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & type-system / `NodeNext` / Deno edge cases | 7 | 9 | 8 |
| Performance / ReDoS safety | — | — | — |
| ADR compliance & repo conventions | 5 | 10 | 10 |
| Diff minimality, clarity & maintainability | 8 | 10 | 10 |
| **Production-only subtotal** | **20 / 30** | **29 / 30** | **28 / 30** |

**Verdict:** Both `docs-tree` (`29/30`) and `chochin` (`28/30`) passed `100%` and crushed `baseline` (`20/30`, failed ADR by omitting the preset fixture); `docs-tree` edged `chochin` by 1 point via one extra `// @ts-expect-error` in `quickApp`, while **`chochin` used `-11.1%` fewer prompt tokens than `docs-tree`** (`818.1k` vs `920.4k`). (`N=1`)

---

See also: [v1.0.4 `hono-v2` RESULTS.md](RESULTS.md) · [Cross-version index](../../RESULTS.md).
