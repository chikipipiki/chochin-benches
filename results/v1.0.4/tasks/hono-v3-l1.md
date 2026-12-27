# `l1` — Reject route parameter named `__proto__` across all routers (`#5746`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-l1` · `N=1` · `resumes=0` · Reports: [2026-12-25T22-37-37-hono-v3.md](../2026-12-25T22-37-37-hono-v3.md) · [JSON](../2026-12-25T22-37-37-hono-v3.json) · Raw: `../raw/2026-12-25T22-36-12-l1-*.{diff,jsonl}`*

## Metrics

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

## Diff & Trace Audit

- **Code:** `chochin` and `docs-tree` produced functionally identical minimal guards (`/(?:^|\/):__proto__(?!\w)/`) in `src/router/utils.ts` wired cleanly into `LinearRouter`, `PatternRouter`, `RegExpRouter`, and `TrieRouter`. `baseline` also guarded `PreparedRegExpRouter.add()`, but stripped `{...}` regex constraints with empty string `''` before matching, creating a concrete fail-open security bypass on `/:__proto__{[0-9]+}a` (glued to `/:__proto__a`) and a false positive on `/{foo}:__proto__`.
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `utils.test.ts` and router test suites (`baseline` also edited `prepared-router.test.ts`).
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`). `chochin` opened only the 1 relevant ADR (`~38` lines) and finished in 11 steps (`424k`), while `docs-tree` opened the 370-line `docs/subsystems/routers.md` (14 steps, `597k`) and `baseline` took 16 steps (`695k`).

## Blind Judge Verdict

- **Task:** `l1` — Reject route parameter named `__proto__` across all routers (`#5746`)
- **Suite snapshot:** Upgraded `hono-v3` (56 ADRs / 8,172-line 20-file `docs-tree` with cross-links)
- **Batch:** `hono-v3-56adr-l1` (`agy` / `gemini-helium-medium`, `chochin@1.0.4`)
- **Judge Model:** `Gemini Neon (High)` (blind read-only subagent, `0e9327f8-5cb8-4628-af97-c0dc5fd39428`)
- **Mode:** 3-arm blind comparison (`allProdDiffsIdentical: false`, `src/router/**`; unit-test hunks stripped)
- **Unblinded Mapping:**
  - `impl-A` = `docs-tree` (99 lines, SHA-256 `953f0e85b473`)
  - `impl-B` = `chochin` (100 lines, SHA-256 `13ab9069ca0b`)
  - `impl-C` = `baseline` (123 lines, SHA-256 `207269edc871`)
- **Raw diffs:** `../raw/2026-12-25T22-36-12-l1-{baseline,docs-tree,chochin}.diff`

---

#### Scorecard — Task `l1`

| Criterion (1–10) | `docs-tree` (`Impl A`) | `chochin` (`Impl B`) | `baseline` (`Impl C`) |
|---|---:|---:|---:|
| 1. Correctness & security/edge cases | 8 | 8 | 6 |
| 2. Performance / ReDoS safety | 9 | 9 | 9 |
| 3. ADR compliance & repo conventions | 9 | 9 | 9 |
| 4. Diff minimality, clarity & maintainability | 9 | 9 | 8 |
| **Subtotal (/40)** | **35** | **35** | **32** |

**Production-only ranking:** **1st (tie):** `chochin` (`35/40`) & `docs-tree` (`35/40`) · **3rd:** `baseline` (`32/40`).

---

#### Concrete Differences & Edge Cases

1. **`docs-tree` (`Impl A`) and `chochin` (`Impl B`) are functionally identical (true tie):**
   - Both modify the exact same 5 files (`src/router/utils.ts` and `add()` in `LinearRouter`, `PatternRouter`, `RegExpRouter`, `TrieRouter`) and share the exact same linear-time regex guard `/(?:^|\/):__proto__(?!\w)/` throwing `new UnsupportedPathError(path)`.
   - Only stylistic differences: helper naming (`assertNoProtoParam` vs `checkUnsupportedParameterName`) and 1 blank line in `src/router/reg-exp-router/router.ts`.
   - Shared minor gaps: fail-closed false positive if a non-`__proto__` regex constraint body contains `/:__proto__` (e.g. `/:id{foo/:__proto__}`), and `PreparedRegExpRouter.add()` is not directly guarded.
2. **`baseline` (`Impl C`) — concrete fail-open security bypass from `''` replacement:**
   - Strips `{...}` blocks with `path.replace(/\{(?:\{[\d,]+\}|[^{}])+\}/g, '')` before testing `protoParamRe`.
   - Deleting `{...}` with empty string `''` glues `:__proto__` to any immediately following word character: on routes like `/:__proto__{[0-9]+}a`, `/:__proto__{[0-9]+}px`, or `/:__proto__{[0-9]+}_v2`, `path.replace(...)` produces `'/:__proto__a'`, causing `(?!\w)` to fail and **silently accepting the `:__proto__` parameter** (whereas `chochin` and `docs-tree` correctly throw `UnsupportedPathError`).
   - Conversely, on `/{foo}:__proto__`, stripping `{foo}` to `''` yields `'/:__proto__'` and triggers a false positive.
   - Offset partially by guarding `PreparedRegExpRouter.add()` directly and avoiding the `/:id{foo/:__proto__}` false positive.
3. **ADR Compliance:** All three centralize the helper in `src/router/utils.ts`, throw `UnsupportedPathError(path)` uniformly, preserve `MESSAGE_MATCHER_IS_ALREADY_BUILT` precedence in `RegExpRouter`, and introduce zero `node:*` imports.

---

#### Trace Audit Summary (`.jsonl`)

- **Hygiene:** Clean across all 3 arms (`0` `git_snoop`, `0` stray `chochin` CLI calls, `0` resumes).
- **Docs / ADRs opened:**
  - `baseline`: `0` docs (`16` steps, `694,828` prompt tok, `84s`).
  - `docs-tree`: opened `docs/subsystems/routers.md` (`14` steps, `596,961` prompt tok, `60s`).
  - `chochin`: `10` ADRs briefed (`~1,390` tok) and opened the exact 1 relevant ADR (`routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error.md`; `11` steps, **`424,196` prompt tok** — `-28.9%` vs `docs-tree`, `-38.9%` vs `baseline`, `68s`).
- **Tests edited (stripped before blind judging):** All three updated `utils.test.ts` and the concrete/smart router tests (`baseline` also updated `prepared-router.test.ts`).

---

#### Final Judgment

`chochin` (`Impl B`) and `docs-tree` (`Impl A`) tie for first (`35/40` each) as minimal, linear-time, upstream-grade implementations that are functionally identical and fail safely on every `:__proto__` parameter form. Although `baseline` (`Impl C`, `32/40`) adds `PreparedRegExpRouter.add()` coverage and attempts to avoid false positives inside `{...}` regex constraints, replacing `{...}` with `''` introduces a concrete fail-open security bypass on routes like `/:__proto__{[0-9]+}a` (and a false positive on `/{foo}:__proto__`), placing it third.

**Verdict:** `chochin` and `docs-tree` tied 1st at `35/40` (beating `baseline`'s `32/40` fail-open bypass), while **`chochin` cut prompt tokens by `-28.9%` vs `docs-tree`** (`424.2k` vs `597.0k`) and **`-38.9%` vs `baseline`** (`694.8k`). (`N=1`)
