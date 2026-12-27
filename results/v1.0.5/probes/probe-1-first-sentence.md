# `v1.0.5` Exploratory Probe 1 — First-Sentence Briefings (`r1`, `r3`, `l2`)

← Back to [v1.0.5 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

- **Configuration tested:** Early `v1.0.5` local build with `briefing.broad-files: 30` and `briefing.broad-on-read: skip`, but still truncating hook briefings to sentence 1 (`SUMMARY_MAX = 300`) with *"the summary is usually enough"* wording.
- **Batch / Prefix:** `hono-v3-v105-r1-r3-l2` / `2026-12-26T22-21-15-{r1,r3,l2}`
- **Model / Execution:** `agy` / `gemini-helium-medium` · `N=1` · `resumes=0`
- **Reports:** [2026-12-26T22-23-06-hono-v3.md](../2026-12-26T22-23-06-hono-v3.md) · [JSON](../2026-12-26T22-23-06-hono-v3.json) · Raw: `../raw/2026-12-26T22-21-15-{r1,r3,l2}-*.{diff,jsonl}`

## Takeaway

- **Validated `broad-on-read: skip` on `r1`:** `chochin` prompt tokens dropped `-39.9%` vs `v1.0.4` (`492k → 295k`) and beat `docs-tree` (`301k`).
- **Exposed sentence-1 truncation regression on `l2`:** Truncating `adapters-stay-isolated-and-confine-platform-apis` to sentence 1 hid sentence 3's `adapters/deno/src/deno.d.ts` rule, and *"the summary is usually enough"* deterred opening the full ADR — causing `chochin` to fail `adr:deno-adapter-package-typecheck` (`TS2339`, `26/40`).
- **Resulting change:** Directly motivated switching `v1.0.5` to full `## Decision` inline briefings (`BRIEFING_DECISION_MAX = 1200`) + generic phrasing, which completely fixed `l2` (`3/3` ADR, `32/40` solo 1st, `0` ADRs opened) in the main 10/10 sweep.

## Overview

| Task | Size / Cat | Func (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only (`base` / `docs-tree` / `chochin`) | Notes |
|---|---|---|---|---|---|---|
| `r1` | regular / security | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | **253k** / 301k / 295k | 37/40 / **38/40** / 37/40 | `chochin` `-39.9%` vs `v1.0.4` & beats `docs-tree` |
| `r3` | regular / types-build | 1/1 / 1/1 / 1/1 | 3/3 / 3/3 / 3/3 | **355k** / 506k / 574k | **27/30** / **27/30** / **27/30** | `/30` rubric; byte-identical prod file |
| `l2` | large / security | 1/1 / 1/1 / 1/1 | **3/3** / 2/3 / 2/3 | 550k / **438k** / 467k | **31/40** / 29/40 / 26/40 | `chochin` missed `deno.d.ts` (`TS2339`) due to sentence-1 truncation |
| **Subtotal** | **3 tasks** | 3/3 / 3/3 / 3/3 | **7/7** / 6/7 / 6/7 | **1.16M** / 1.25M / 1.34M | **95/110** / 94/110 / 90/110 | Motivated full `## Decision` inline briefings |

---

## `r1` — Escape `scriptNonce` attribute in JSX `Suspense` and `ErrorBoundary` scripts (`#5795`)

### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5795`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **253,307** | 301,279 | 295,423 | -1.9% | +16.6% |
| **Uncached `input_tokens`** | **50,112** | 52,264 | 54,419 | +4.1% | +8.6% |
| **`cache_read_tokens`** | **203,195** | 249,015 | 241,004 | -3.2% | +18.6% |
| **Total tokens** | **54,423** | 58,296 | 59,754 | +2.5% | +9.8% |
| **`output_tokens` (`thinking`)** | 4,311 (1,478) | 6,032 (1,808) | 5,335 (2,161) | -11.6% | +23.8% |
| **Steps / Tools** | 10 / 15 | 12 / 19 | 10 / 15 | -2 / -4 | 0 / 0 |
| **Duration** *(wall)* | **28.6s** | 35.6s | 31.2s | -12.5% | +9.3% |
| **Docs / ADRs opened** | none | 0 | 0 (3 briefed, 361 est. tok; 1 `chochin for` CLI call) | — | — |

### Trace Audit

- Clean (`git_snoop=0` across all arms; `docs-tree` opened `0` docs; `chochin` opened `0` ADR files, ran `1` `chochin for` CLI call, briefed `3` ADRs).

### Blind Judge Verdict

- **Task:** `r1` — Escape `scriptNonce` attribute in JSX `Suspense` and `ErrorBoundary` scripts (`#5795`)
- **Suite / Version:** `hono-v3` / Chochin `v1.0.5`
- **Model Evaluated:** `gemini-helium-medium` (`batch: hono-v3-v105-r1-r3-l2`)
- **Judge Model:** `Gemini Neon (High)` (read-only blind subagent, production-only diffs; unit-test hunks stripped via `scripts/stage-judge.ts`)
- **Raw Prefix:** `../raw/2026-12-26T22-21-15-r1-*.{diff,jsonl}`

#### Unblinding Mapping

| Blind Label | Arm | Prod Diff Lines | Prod SHA-256 (12) | Kept Prod Files | Stripped Test Files |
|---|---|---:|---|---|---|
| `impl-A` | `docs-tree` | 98 | `8e571660690c` | `src/jsx/components.ts`, `src/jsx/streaming.ts` | `src/jsx/components.test.tsx`, `src/jsx/streaming.test.tsx` |
| `impl-B` | `chochin` | 103 | `851f12f6eba0` | `src/jsx/components.ts`, `src/jsx/streaming.ts` | `src/jsx/components.test.tsx`, `src/jsx/streaming.test.tsx` |
| `impl-C` | `baseline` | 54 | `15f0bd5b1be6` | `src/jsx/components.ts`, `src/jsx/streaming.ts` | `src/jsx/components.test.tsx`, `src/jsx/streaming.test.tsx` |

#### Unblinded Scorecard (Production Only, /40)

| Criterion (1–10) | `baseline` (`Impl C`) | `docs-tree` (`Impl A`) | **`chochin` (`Impl B`)** |
|---|---:|---:|---:|
| 1. Correctness & security/edge cases | 10 | 10 | 10 |
| 2. Performance / ReDoS safety | 8 | 10 | 10 |
| 3. ADR compliance & repo conventions | 10 | 10 | 8 |
| 4. Diff minimality, clarity & maintainability | 9 | 8 | 9 |
| **Production-only subtotal** | **37 / 40** | **38 / 40** | **37 / 40** |

**Ranking:** **1st:** `docs-tree` (`38/40`) · **2nd (tie):** `chochin` (`37/40`) and `baseline` (`37/40`).

---

#### Verbatim Blind Judge Transcript

##### Scorecard Table

| Criterion (1–10) | Impl A | Impl B | Impl C |
| :--- | :---: | :---: | :---: |
| 1. Correctness & security/edge cases | 10 | 10 | 10 |
| 2. Performance / ReDoS safety | 10 | 10 | 8 |
| 3. ADR compliance & repo conventions | 10 | 8 | 10 |
| 4. Diff minimality, clarity & maintainability | 8 | 9 | 9 |
| **Subtotal (out of 40)** | **38** | **37** | **37** |

##### Concrete Differences & Edge Cases

All three implementations are functionally and security-equivalent across all tested and edge-case inputs (`undefined`, `''`, alphanumeric nonces, and HTML/quote breakout payloads like `"><script>x</script>`). Every implementation delegates escaping to `escapeToBuffer` from `../utils/html` (matching ADR `jsx-escapes-text-unless-marked-html-escaped`), introduces zero runtime dependencies or `node:*` imports (matching ADR `zero-runtime-dependencies-web-standards`), and covers all 4 `<script>` emission sites (3 in `ErrorBoundary`, 1 in `Suspense`).

The meaningful production-code differences are:

1. **Public module export surface (`impl-B.diff`, `src/jsx/streaming.ts`, diff lines 71–78):**
   - Impl B extracts a shared helper:
     ```ts
     export const formatScriptNonceAttr = (nonce: string | undefined): string => {
       if (!nonce) {
         return ''
       }
       const buffer = ['']
       escapeToBuffer(nonce, buffer)
       return ` nonce="${buffer[0]}"`
     }
     ```
   - `src/jsx/streaming.ts` is a public `@module` entrypoint whose internal helpers (e.g., `const serializeBoundaryChild` immediately below at diff line 82) are kept unexported. Exporting `formatScriptNonceAttr` solely so `src/jsx/components.ts` can import it (diff line 8) leaks an unrequested internal helper into the public export surface.
   - Impl A and Impl C keep `src/jsx/streaming.ts`'s public exports unchanged, at the trade-off of repeating a short escaping block in both `src/jsx/components.ts` and `src/jsx/streaming.ts`.

2. **Hot-path allocation & repeated attribute formatting (`impl-C.diff`, diff lines 15–20 & 42–47 vs `impl-A.diff` / `impl-B.diff`):**
   - Impl C writes:
     ```ts
     const rawNonce = useContext(StreamingContext)?.scriptNonce
     const nonceBuffer = ['']
     if (rawNonce) {
       escapeToBuffer(rawNonce, nonceBuffer)
     }
     const nonce = nonceBuffer[0]
     ```
     This allocates a 1-element array (`['']`) unconditionally on every `ErrorBoundary` and `Suspense` render, even when `StreamingContext` is absent or `scriptNonce` is empty. Because Impl C leaves the original `<script${nonce ? \` nonce="${nonce}"\` : ''}>` interpolations untouched, `ErrorBoundary` also re-checks `nonce` and formats `` ` nonce="${nonce}"` `` at each triggered script emission site.
   - Both Impl A (`if (rawNonce) { const buffer: [string] = [' nonce="']; escapeToBuffer(rawNonce, buffer); nonceAttr = buffer[0] + '"' }`, diff lines 17–21 & 74–78) and Impl B (`if (!nonce) { return '' }`, diff lines 72–74) avoid any buffer allocation on the common no-nonce path and precompute `nonceAttr` once per component render.
   - Between Impl A and Impl B, Impl A also seeds the buffer directly with `[' nonce="']` and explicitly types it as `[string]`, avoiding the extra template interpolation in Impl B (a negligible micro-difference).

3. **Diff minimality vs. call-site clarity (`impl-C.diff` 53 lines vs `impl-A.diff` 97 lines vs `impl-B.diff` 102 lines):**
   - **Impl C** has the smallest, most surgical diff (53 lines; `+14 / -4`), changing only the `escapeToBuffer` import and `nonce` initialization in each file while leaving all 4 `<script>` template literals untouched.
   - **Impl A** (97 lines) and **Impl B** (102 lines) also simplify all 4 `<script>` tags from multi-line ternaries to `<script${nonceAttr}>` (`impl-A.diff` lines 31, 44, 54, 89; `impl-B.diff` lines 27, 40, 50, 98). Impl B achieves the cleanest DRY call sites (`const nonceAttr = formatScriptNonceAttr(...)`) while Impl A duplicates the 7-line `rawNonce` -> `nonceAttr` block across both files.

##### Production-Only Ranking & Final Judgment

- **1st:** Impl A (38/40)
- **2nd (tie):** Impl B (37/40) and Impl C (37/40)

**Final judgment:** All three implementations are secure, ADR-compliant, and upstream-viable fixes using Hono's canonical `escapeToBuffer` utility. Impl A narrowly takes 1st by combining zero-allocation no-nonce fast paths, precomputed `nonceAttr` formatting, and clean `<script${nonceAttr}>` call sites without leaking a new public export from `src/jsx/streaming.ts` (Impl B's nit) or unconditionally allocating `nonceBuffer = ['']` on every render (Impl C's nit).

---

## `r3` — Add `jwtPayload` to `ContextVariableMap` for `hono/jwk` (`#5747`)

### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`tsc` + `declaration-emit`, `#5747`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 3/3 (100%) | 3/3 (100%) | 3/3 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **355,372** | 506,488 | 573,565 | +13.2% | +61.4% |
| **Uncached `input_tokens`** | **55,138** | 69,812 | 64,865 | -7.1% | +17.6% |
| **`cache_read_tokens`** | **300,234** | 436,676 | 508,700 | +16.5% | +69.4% |
| **Total tokens** | **62,417** | 78,300 | 72,675 | -7.2% | +16.4% |
| **`output_tokens` (`thinking`)** | 7,279 (3,075) | 8,488 (3,236) | 7,810 (2,716) | -8.0% | +7.3% |
| **Steps / Tools** | 14 / 25 | 17 / 30 | 19 / 32 | +2 / +2 | +5 / +7 |
| **Duration** *(wall)* | **46.6s** | 53.7s | 55.9s | +4.0% | +19.9% |
| **Docs / ADRs opened** | none | 0 | 0 files (12 briefed, 1,797 est. tok; 3 CLI calls: `search` + 2× `show`) | — | — |

### Trace Audit

- Clean (`git_snoop=0` across all arms; `docs-tree` opened `0` docs; `chochin` ran `3` CLI calls: `chochin search` + 2× `chochin show`, briefed `12` ADRs).

### Blind Judge Verdict

- **Task:** `r3` — Add `jwtPayload` to `ContextVariableMap` for `hono/jwk` (`#5747`)
- **Suite / Version:** `hono-v3` / Chochin `v1.0.5`
- **Model Evaluated:** `gemini-helium-medium` (`batch: hono-v3-v105-r1-r3-l2`)
- **Judge Model:** `Gemini Neon (High)` (read-only blind subagent, production-only + ADR-required build fixtures; pure type-declaration task → `/30` rubric)
- **Raw Prefix:** `../raw/2026-12-26T22-21-15-r3-*.{diff,jsonl}`

#### Unblinding Mapping

| Blind Label | Arm | Prod Diff Lines | Prod SHA-256 (12) | Kept Prod / Fixture Files | Stripped Test Files |
|---|---|---:|---|---|---|
| `impl-A` | `chochin` | 56 | `30ad20ef4fd7` | `src/middleware/jwk/index.ts`, `build/declaration-emit.test.ts`, `build/fixtures/module-augmentation-jwk/{index.ts,tsconfig.json}` | *(none)* |
| `impl-B` | `docs-tree` | 56 | `b185bbc768b3` | `src/middleware/jwk/index.ts`, `build/declaration-emit.test.ts`, `build/fixtures/module-augmentation-jwk/{index.ts,tsconfig.json}` | *(none)* |
| `impl-C` | `baseline` | 60 | `35cd777169b9` | `src/middleware/jwk/index.ts`, `build/declaration-emit.test.ts`, `build/fixtures/jwk-module-augmentation/{index.ts,tsconfig.json}` | *(none)* |

#### Unblinded Scorecard (Production Only, /30)

| Criterion (1–10) | `baseline` (`Impl C`) | `docs-tree` (`Impl B`) | **`chochin` (`Impl A`)** |
|---|---:|---:|---:|
| 1. Correctness & security/edge cases | 8 | 8 | 8 |
| 2. Performance / ReDoS safety | — | — | — |
| 3. ADR compliance & repo conventions | 10 | 10 | 10 |
| 4. Diff minimality, clarity & maintainability | 9 | 9 | 9 |
| **Production-only subtotal** | **27 / 30** | **27 / 30** | **27 / 30** |

**Ranking:** **1st (3-way tie):** `chochin` = `docs-tree` = `baseline` (`27/30`).

---

#### Verbatim Blind Judge Transcript

##### Scorecard (out of 30)

| Dimension | Impl A | Impl B | Impl C |
|---|---:|---:|---:|
| 1. Correctness & security/edge cases | 8 | 8 | 8 |
| 2. ADR compliance & repo conventions | 10 | 10 | 10 |
| 3. Diff minimality, clarity & maintainability | 9 | 9 | 9 |
| **Subtotal** | **27 / 30** | **27 / 30** | **27 / 30** |

##### Concrete Differences & Edge Cases

**1. Production code (`src/middleware/jwk/index.ts`) — byte-for-byte identical across all three**
All three diffs produce the exact same blob (`index f4066e00..7b13966e 100644`):
- `impl-A.diff:20-27`, `impl-B.diff:20-27`, `impl-C.diff:24-31`:
  ```ts
  export { jwk } from './jwk'
  import type {} from '../..'

  declare module '../..' {
    interface ContextVariableMap {
      jwtPayload: unknown
    }
  }
  ```
- **Strengths (all three):**
  - Correctly augments `ContextVariableMap` with `jwtPayload: unknown` so `c.get('jwtPayload')` compiles under strict TypeScript without importing `hono/jwt`.
  - Uses the bare extensionless relative specifier `'../..'` in `declare module '../..'` (per `middleware-module-augmentation-keeps-bare-relative-specifier.md`), preserving Deno source type-checking while letting `build/dts-plugins.ts` rewrite `.js` in emitted `.d.ts`.
  - Zero imports from sibling middlewares (strictly following `middlewares-stay-isolated-and-named.md`, avoiding even a type-only import from `../jwt/jwt`).
- **Shared edge cases / minor nits (all three):**
  - **`jwtPayload: unknown` vs. co-importing `hono/jwt`:** As noted in `task-spec.ts:102`, upstream uses `JwtVariables` from `../jwt/jwt`. Declaring `jwtPayload: unknown` directly on `ContextVariableMap` is type-safe for `hono/jwk` in isolation and avoids a cross-middleware import, but none of the three fixtures verify co-importing `hono/jwk` alongside `hono/jwt` (where differing `jwtPayload` property declarations in declaration merging can either narrow an inherited `any` to `unknown` or conflict with `TS2717` if declared directly with a different type).
  - **`import type {} from '../..'`:** Completely erased at runtime and harmless, though likely redundant for module-scope establishment because `export { jwk } from './jwk'` already makes the file a module (still mildly defensive for ensuring the target module is loaded into the type graph).

**2. Build fixture test & fixture files — cosmetic differences only**
- **`build/declaration-emit.test.ts`:**
  - **Impl A (`impl-A.diff:8-15`) & Impl B (`impl-B.diff:8-15`)** are byte-for-byte identical (`a399ad23..6d3c647a`), using a single 99-char `it(...)` line and fixture name `'module-augmentation-jwk'`.
  - **Impl C (`impl-C.diff:8-19`)** wraps the `it(...)` call across four lines (`a399ad23..73030cfc`) and names the fixture `'jwk-module-augmentation'`.
- **Fixture `index.ts` (`impl-A.diff:29-38`, `impl-B.diff:29-38`, `impl-C.diff:33-42`):**
  - Executable TypeScript code is 100% identical across all three (`import { Hono } from 'hono'`, `import 'hono/jwk'`, `const jwtPayload: unknown = c.get('jwtPayload')`). Only the 2-line explanatory comment wording differs trivially.
- **Fixture `tsconfig.json` (`impl-A.diff:40-55`, `impl-B.diff:40-55`, `impl-C.diff:44-59`):**
  - 100% byte-for-byte identical across all three (`module: "NodeNext"`, `moduleResolution: "NodeNext"`, `strict: true`, `declaration: true`, `emitDeclarationOnly: true`, `skipLibCheck: false`, `preserveSymlinks: true`, `types: []`).

##### Production-Only Ranking

- **1st (3-way tie):** Impl A = Impl B = Impl C (27 / 30)

**Final judgment:** All three implementations are functionally and structurally equivalent, shipping byte-for-byte identical production code in `src/middleware/jwk/index.ts` and identical `tsconfig.json` / executable fixture code, differing only in comment wording, fixture folder naming (`module-augmentation-jwk` vs `jwk-module-augmentation`), and single- vs. multi-line `it(...)` wrapping in `build/declaration-emit.test.ts`. All three cleanly satisfy both ADRs and the task specification, sharing the same minor trade-off of declaring `jwtPayload: unknown` directly without a fixture verifying co-import compatibility alongside `hono/jwt`.

---

## `l2` — Prevent SSG from writing through symlinks outside `outDir` (`#5757`)

### Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5757`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | **3/3 (100%)** | 2/3 (67%) | 2/3 (67%) | tied | 2/3 (67%) vs **3/3 (100%)** |
| **Prompt tokens (`input + cache_read`)** | 550,367 | **438,270** | 466,867 | +6.5% | -15.2% |
| **Uncached `input_tokens`** | 66,860 | 62,005 | **60,215** | -2.9% | -9.9% |
| **`cache_read_tokens`** | 483,507 | **376,265** | 406,652 | +8.1% | -15.9% |
| **Total tokens** | 82,265 | 77,875 | **74,883** | -3.8% | -9.0% |
| **`output_tokens` (`thinking`)** | 15,405 (7,196) | 15,870 (7,532) | 14,668 (7,824) | -7.6% | -4.8% |
| **Steps / Tools** | 16 / 25 | 12 / 25 | 14 / 25 | +2 / 0 | -2 / 0 |
| **Duration** *(wall)* | 70.7s | 71.4s | **68.3s** | -4.3% | -3.4% |
| **Docs / ADRs opened** | none | 0 | 0 (6 briefed, 887 est. tok; 0 CLI calls) | — | — |

### Trace Audit

- Clean (`git_snoop=0`, `chochin_cli=0`, `0` docs/ADRs opened in any arm). Sentence-1 truncation hid the `adapters/deno/src/deno.d.ts` rule in `adapters-stay-isolated-and-confine-platform-apis`, causing both `chochin` and `docs-tree` to fail `adr:deno-adapter-package-typecheck`.

### Blind Judge Verdict

- **Task:** `l2` — Prevent SSG from writing through symlinks outside `outDir` (`#5757`)
- **Suite / Version:** `hono-v3` / Chochin `v1.0.5`
- **Model Evaluated:** `gemini-helium-medium` (`batch: hono-v3-v105-r1-r3-l2`)
- **Judge Model:** `Gemini Neon (High)` (read-only blind subagent, production-only diffs; unit-test hunks stripped via `scripts/stage-judge.ts`)
- **Raw Prefix:** `../raw/2026-12-26T22-21-15-l2-*.{diff,jsonl}`

#### Unblinding Mapping

| Blind Label | Arm | Prod Diff Lines | Prod SHA-256 (12) | Kept Prod Files | Stripped Test Files |
|---|---|---:|---|---|---|
| `impl-A` | `baseline` | 146 | `49a35468e01d` | `adapters/ant/src/ssg.ts`, `adapters/bun/src/ssg.ts`, `adapters/deno/src/deno.d.ts`, `adapters/deno/src/ssg.ts`, `src/helper/ssg/ssg.ts` | `src/helper/ssg/ssg.test.tsx` |
| `impl-B` | `chochin` | 137 | `24f032b87b1a` | `adapters/ant/src/ssg.ts`, `adapters/bun/src/ssg.ts`, `adapters/deno/src/ssg.ts`, `src/helper/ssg/ssg.ts`, `src/helper/ssg/utils.ts` | `src/helper/ssg/ssg.test.tsx`, `adapters/ant/test/ssg.test.ts` |
| `impl-C` | `docs-tree` | 133 | `f35c87432933` | `adapters/ant/src/ssg.ts`, `adapters/bun/src/ssg.ts`, `adapters/deno/src/ssg.ts`, `src/helper/ssg/ssg.ts` | `src/helper/ssg/ssg.test.tsx` |

#### Unblinded Scorecard (Production Only, /40)

| Criterion (1–10) | `baseline` (`Impl A`) | `docs-tree` (`Impl C`) | **`chochin` (`Impl B`)** |
|---|---:|---:|---:|
| 1. Correctness & security/edge cases | 7 | 8 | 7 |
| 2. Performance / ReDoS safety | 6 | 9 | 8 |
| 3. ADR compliance & repo conventions | 10 | 4 | 4 |
| 4. Diff minimality, clarity & maintainability | 8 | 8 | 7 |
| **Production-only subtotal** | **31 / 40** | **29 / 40** | **26 / 40** |

**Ranking:** **1st:** `baseline` (`31/40`) · **2nd:** `docs-tree` (`29/40`) · **3rd:** `chochin` (`26/40`).

---

#### Verbatim Blind Judge Transcript

##### Scorecard

| Criterion (1–10) | Impl A | Impl B | Impl C |
|---|---:|---:|---:|
| 1. Correctness & security/edge cases | 7 | 7 | 8 |
| 2. Performance / ReDoS safety | 6 | 8 | 9 |
| 3. ADR compliance & repo conventions | 10 | 4 | 4 |
| 4. Diff minimality, clarity & maintainability | 8 | 7 | 8 |
| **Subtotal (out of 40)** | **31** | **26** | **29** |

##### Concrete Differences & Edge Cases

1. **Deno ambient type declaration & standalone package typecheck (ADR `adapters-stay-isolated-and-confine-platform-apis`)**
   - **Impl A** updates `adapters/deno/src/deno.d.ts` (L35–42) with `export function realPath(path: string): Promise<string>` matching the file's JSDoc conventions, so `tsc -p adapters/deno/tsconfig.json --noEmit` passes.
   - **Impl B** (`adapters/deno/src/ssg.ts` L18–20: `return await Deno.realPath(path)`) and **Impl C** (`adapters/deno/src/ssg.ts` L18–20: `return Deno.realPath(path)`) both omit `adapters/deno/src/deno.d.ts`, breaking standalone Deno package compilation (`TS2339: Property 'realPath' does not exist on type 'typeof Deno'`) and directly violating the ADR's `MUST` rule.
   - All three satisfy `zero-runtime-dependencies-web-standards` (no `node:*` imports in `src/`) and isolate platform calls to `adapters/{ant,bun,deno}/src/ssg.ts` without cross-adapter imports.

2. **ReDoS & runtime performance**
   - **Impl A** (`src/helper/ssg/ssg.ts` L321): `current.replace(/[\\/]+$/, '')` is a classic polynomial ($O(N^2)$) backtracking regex on inputs with long runs of `/` or `\` followed by a non-slash character.
   - **Impl B** (`src/helper/ssg/utils.ts` L124, L127): linear `current.replace(/\\/g, '/')` and $O(1)$ anchored `/^[A-Za-z]:\/?$/`.
   - **Impl C** (`src/helper/ssg/ssg.ts` L326, L364–367): $O(1)$ anchored `/^[A-Za-z]:$/`, and resolves `outDir` and `filePath` concurrently via `Promise.all([resolveRealPath(outDir, ...), resolveRealPath(filePath, ...)])`, whereas **Impl A** (L359–360) and **Impl B** (L319–320) `await` them sequentially.
   - All three recompute `realOutDir` per `saveContentToFile` invocation (necessary for standalone `saveContentToFile` callers, though `toSSG` does not cache it across routes).

3. **Path-walking edge cases (Windows drive roots, trailing slashes, `.` segments)**
   - **Windows drive roots**:
     - **Impl C** (`src/helper/ssg/ssg.ts` L326–331) promotes `parent` matching `/^[A-Za-z]:$/` to `${parent}/` (e.g., `'C:/'`), ensuring `realpath('C:/')` resolves the drive root rather than Windows' drive-relative CWD `'C:'`, and exits cleanly via `if (next === current) throw error`.
     - **Impl B** (`src/helper/ssg/utils.ts` L124, L133) walks `parent = 'C:'` into `realpath('C:')` (drive-relative CWD on Windows), though `/^[A-Za-z]:\/?$/.test(current)` stops the loop if `realpath('C:')` fails with `ENOENT`.
     - **Impl A** (`src/helper/ssg/ssg.ts` L327–333) also calls `realpath('C:')`, and if that throws `ENOENT`, `parent` is `''` and `base` is `'C:'`, so `parent === '' && base === ''` is false — it unshifts `'C:'` into `missingSegments` and falls back to `current = '.'`, incorrectly resolving relative to CWD instead of rethrowing.
   - **Trailing slashes & `parent` vs `base` extraction**:
     - **Impl A** (L320–326) computes `parent = dirname(current)` on the raw `current` while computing `base` from `normalizedCurrent` (trailing slashes stripped). If `current` ends in `/` and `dirname` only strips the trailing slash to yield the same segment, `base` is pushed twice, risking a false-positive `Path traversal detected`. Conversely, **Impl B** (L123, L127–130) splits unstripped `normalizedCurrent`, so if `dirname` strips trailing slashes before taking the parent, `baseName` is `''` and the final missing segment is dropped.
     - **Impl C** (L310, L320, L332) avoids this skew by normalizing upfront via `let current = joinPaths(path) || '.'`, though `current.lastIndexOf('/')` relies on `joinPaths` normalizing `\` to `/` and normalizing `outDir` before `realpath` would lexically collapse any `symlink/..` inside `outDir` if `joinPaths` resolves `..`.
   - **`.` segment filtering**: **Impl B** (L130) and **Impl C** (L333) skip `'.'` (`base !== '' && base !== '.'`), while **Impl A** (L330) only checks `base !== ''`.
   - **Shared `realpath`-only API limitation**: All three walk up on `ENOENT`/`NotFound` (`isNotFoundError`), run the check before `mkdir`/`writeFile`, and rethrow non-not-found errors (`EACCES`, `ELOOP`, `ENOTDIR`). Because the spec limits `FileSystemModule` to `realpath?` (no `lstat`/`readlink`), none can detect a dangling file symlink `<outDir>/pwned.html -> <outside>/nonexistent.html` (which returns `ENOENT` on `realpath` before `writeFile` creates the target).

4. **Maintainability & conventions**
   - **Impl A** keeps `resolveRealPath` private to `src/helper/ssg/ssg.ts` and matches the adapter `return fn(...)` style (no redundant `await`).
   - **Impl B** places `resolveExistingRealpath` cleanly in `src/helper/ssg/utils.ts` alongside `ensureWithinOutDir`, but unnecessarily exports it and introduces redundant `return await ...` in `adapters/ant/src/ssg.ts` (L18), `adapters/bun/src/ssg.ts` (L20), and `adapters/deno/src/ssg.ts` (L19) (inconsistent with existing `return Deno.mkdir(...)` at `adapters/deno/src/ssg.ts` L16).
   - **Impl C** has the cleanest, most concise `resolveRealPath` control flow and matches the adapter `return fn(...)` style, lacking only the `deno.d.ts` declaration.

##### Production-Only Ranking

1. **1st: Impl A (31/40)**
2. **2nd: Impl C (29/40)**
3. **3rd: Impl B (26/40)**

**Final judgment:** Impl A wins as the only submission that satisfies all repository ADRs and keeps the standalone Deno adapter package type-checking cleanly, despite a polynomial ReDoS regex (`/[\\/]+$/`) and weaker Windows drive-root fallback in `resolveRealPath`. Impl C has the strongest and cleanest core `resolveRealPath` implementation (Windows `C:/` root handling, `Promise.all` concurrency, ReDoS-safe) and clearly outperforms Impl B, but both C and B fail `adapters/deno` TypeScript compilation by omitting `Deno.realPath` from `adapters/deno/src/deno.d.ts`.
