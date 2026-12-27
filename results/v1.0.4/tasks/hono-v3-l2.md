# `l2` — Prevent SSG from writing through symlinks outside `outDir` (`#5757`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-l2` · `N=1` · `resumes=0` · Reports: [2026-12-25T22-48-50-hono-v3.md](../2026-12-25T22-48-50-hono-v3.md) · [JSON](../2026-12-25T22-48-50-hono-v3.json) · Raw: `../raw/2026-12-25T22-47-36-l2-*.{diff,jsonl}`*

## Metrics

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

## Diff & Trace Audit

- **Code:** All three kept `src/helper/ssg/ssg.ts` free of `node:*` imports and wired `realpath` into `adapters/{ant,bun,deno}/src/ssg.ts` with zero cross-adapter imports. **`chochin` was the only arm** that also declared `Deno.realPath` in `adapters/deno/src/deno.d.ts`, keeping `tsc -p adapters/deno/tsconfig.json --noEmit` green, while combining fail-closed root `ENOENT` handling, $O(k)$ segment assembly, and a single pre-`mkdir` guard. Both `baseline` (fail-open root `ENOENT`) and `docs-tree` (root `dirPath.length + 1` slicing bug, `isNotFoundError` early-return flaw, 3× redundant `realpath` walks, and `/\/+$/` ReDoS regex) broke standalone `@hono/deno` compilation (`TS2339`).
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `src/helper/ssg/ssg.test.tsx` (`baseline` also edited `src/helper/ssg/utils.test.ts`).
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`). `docs-tree` opened **0** files under `docs/` (never pulling `docs/subsystems/adapters.md` or `docs/security.md`), whereas Chochin's push briefing (`~887` tok) led `chochin` to update `adapters/deno/src/deno.d.ts` and type-check all three adapter packages (`ant`, `bun`, `deno`).

## Blind Judge Verdict

- **Task:** `l2` — Prevent SSG from writing through symlinks outside `outDir` (`#5757`)
- **Suite snapshot:** Upgraded `hono-v3` (56 ADRs / 8,172-line 20-file `docs-tree` with cross-links)
- **Batch:** `hono-v3-56adr-l2` (`agy` / `gemini-helium-medium`, `chochin@1.0.4`)
- **Judge Model:** `Gemini Neon (High)` (blind read-only subagent, `fae6e4be-e8f9-4080-93e3-cd31ceb56c1e`)
- **Mode:** 3-arm blind comparison (`allProdDiffsIdentical: false`, `src/helper/ssg/*` + `adapters/{ant,bun,deno}/src/*`; unit-test hunks stripped)
- **Unblinded Mapping:**
  - `impl-A` = `baseline` (144 lines, SHA-256 `4d6702a066dc`) — **FAILED** `adr:deno-adapter-package-typecheck` (`TS2339: Property 'realPath' does not exist on type 'typeof Deno'`, ADR `2/3`)
  - `impl-B` = `chochin` (160 lines, SHA-256 `b92f55890364`) — **passed `1/1` func, `3/3` ADR (`100%`)**
  - `impl-C` = `docs-tree` (148 lines, SHA-256 `9e019dbd4366`) — **FAILED** `adr:deno-adapter-package-typecheck` (`TS2339: Property 'realPath' does not exist on type 'typeof Deno'`, ADR `2/3`)
- **Raw diffs:** `../raw/2026-12-25T22-47-36-l2-{baseline,docs-tree,chochin}.diff`

---

#### Scorecard — Task `l2`

| Criterion (1–10) | `baseline` (`Impl A`) | `chochin` (`Impl B`) | `docs-tree` (`Impl C`) |
|---|---:|---:|---:|
| 1. Correctness & security/edge cases | 7 | 8 | 6 |
| 2. Performance / ReDoS safety | 8 | 9 | 6 |
| 3. ADR compliance & repo conventions | 4 | 10 | 4 |
| 4. Diff minimality, clarity & maintainability | 8 | 8 | 6 |
| **Subtotal (/40)** | **27** | **35** | **22** |

**Production-only ranking:** **1st:** `chochin` (`35/40`) · **2nd:** `baseline` (`27/40`) · **3rd:** `docs-tree` (`22/40`).

---

#### Concrete Differences & Edge Cases

1. **Deno ambient type declaration (`adapters-stay-isolated-and-confine-platform-apis`):**
   - **`chochin` (`Impl B`)** is the **only** arm that declared `export function realPath(path: string): Promise<string>` in `adapters/deno/src/deno.d.ts`, keeping `tsc -p adapters/deno/tsconfig.json --noEmit` green (`3/3` ADR).
   - Both **`baseline` (`Impl A`)** and **`docs-tree` (`Impl C`)** called `Deno.realPath(path)` in `adapters/deno/src/ssg.ts` without declaring it in `adapters/deno/src/deno.d.ts`, breaking standalone `@hono/deno` compilation (`TS2339`).
2. **Fail-closed vs. fail-open on root `ENOENT`:**
   - **`baseline` (`Impl A`)** fails open (`if (!parts) return targetPath`) when walk-up hits a root that still throws `ENOENT`; both **`chochin`** and **`docs-tree`** fail closed by rethrowing.
3. **Root-directory slicing bug, `isNotFoundError` bug & `/\/+$/` ReDoS regex (`docs-tree` / `Impl C`):**
   - When `dirPath === '/'`, `filePath.slice(dirPath.length + 1)` slices off the first character of the filename (`'/index.html'` → `'ndex.html'`).
   - Performs 3 redundant `resolveRealpath` walks per newly created directory (vs 1 pre-`mkdir` check in `chochin` and `baseline`).
   - `isNotFoundError` returns early whenever `'code' in error` is true, misclassifying objects carrying `{ code: undefined, name: 'NotFound' }`, and uses `instanceof Error` for `NotFound`.
   - Uses `path.replace(/\\/g, '/').replace(/\/+$/, '')` — the unanchored trailing `/\/+$/` $O(n^2)$ polynomial-backtracking regex explicitly warned against in `docs/security.md` — plus `O(k^2)` `suffix.unshift(base)`.
4. **Performance & linear segment assembly (`chochin` / `Impl B`):**
   - Uses only anchored $O(1)$ `/^[A-Za-z]:\/?$/`, collects missing segments via `push` + `reverse()` ($O(k)$), and validates once before `mkdir`.

---

#### Trace Audit Summary (`.jsonl`)

- **Hygiene:** Clean across all 3 arms (`0` `git_snoop`, `0` stray `chochin` CLI calls, `0` resumes).
- **Docs / ADRs opened (textbook push vs. pull proof):**
  - `baseline`: `0` docs (`10` steps, `288,900` prompt tok) — missed `deno.d.ts`, failed `@hono/deno` compile.
  - `docs-tree`: **`0` files opened in `docs/`** (`10` steps, `350,296` prompt tok) — never pulled `docs/subsystems/adapters.md` or `docs/security.md`, shipping BOTH a broken `@hono/deno` compile (`TS2339`) AND a `/\/+$/` ReDoS regex!
  - `chochin`: `6` ADRs briefed via push hooks (`~887` tok, `0` full ADR files read; `12` steps, `407,243` prompt tok) — the 1-line briefing prompted it to update `adapters/deno/src/deno.d.ts` and run `tsc -p adapters/{ant,bun,deno}/tsconfig.json`, making it the **only** arm to pass `100%`.
- **Tests edited (stripped before blind judging):** All three updated `src/helper/ssg/ssg.test.tsx` (`baseline` also edited `src/helper/ssg/utils.test.ts`).

---

#### Final Judgment

`chochin` (`Impl B`, `35/40`) is the clear winner: it is the only implementation that fulfills `adapters-stay-isolated-and-confine-platform-apis` by declaring `Deno.realPath` in `adapters/deno/src/deno.d.ts` so the standalone Deno package type-checks, while combining fail-closed root error handling, linear segment assembly, ReDoS-safe regexes, and a minimal pre-`mkdir` guard. `baseline` (`Impl A`, `27/40`) ranks ahead of `docs-tree` (`Impl C`, `22/40` — dual-check bloat, root `dirPath.length + 1` slicing bug, `isNotFoundError` flaw, and `/\/+$/` backtracking regex), but both `baseline` and `docs-tree` fail standalone Deno package type-checking.

**Verdict:** Decisive solo win for `chochin` (`35/40`, only arm to pass `3/3` ADR checks and keep `@hono/deno` compiling) over `baseline` (`27/40`, `TS2339` + fail-open root) and `docs-tree` (`22/40`, `TS2339` + `/\/+$/` ReDoS + root slicing bug after opening `0` docs); `chochin`'s `+16.3%` prompt tokens vs `docs-tree` paid for the 2 turns fixing `deno.d.ts` and running adapter `tsc` checks. (`N=1`)
