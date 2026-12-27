# `l3` — Type middleware context variables when using `hono/tiny` and `hono/quick` (`#5768`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-l3` · `N=1` · `resumes=0` · Reports: [2026-12-26T20-39-20-hono-v3.md](../2026-12-26T20-39-20-hono-v3.md) · [JSON](../2026-12-26T20-39-20-hono-v3.json) · Raw: `../raw/2026-12-26T20-37-41-l3-*.{diff,jsonl}`*

## Metrics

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

## Diff & Trace Audit

- **Code:** All three produced byte-identical production edits across all 6 augmenting middlewares (`jwk`, `jwt`, `language`, `request-id`, `secure-headers`, `timing`), shifting `declare module '../..'` (and `import type {} from '../..'` in `jwk`/`jwt`) to bare extensionless `'../../context'` while leaving `build/dts-plugins.ts` intact. `baseline` omitted `build/declaration-emit.test.ts` and `build/fixtures/` entirely (failing `adr:dts-plugin-and-preset-fixture-coverage`). `chochin` and `docs-tree` produced byte-identical `build/declaration-emit.test.ts` and `build/fixtures/preset-augmentation/tsconfig.json`, differing only by one extra `// @ts-expect-error` negative-key check inside `quickApp` in `docs-tree`'s `index.ts`.
- **Trace hygiene:** Clean across all 3 arms (`0` future-commit snoops — `git log`/`git show` touched only pre-`HEAD` ancestors `<= 2b07503c885c`; `0` stray `chochin` CLI calls). Both `docs-tree` (`docs/build-and-packaging.md`) and `chochin` (`middleware-module-augmentation-keeps-bare-relative-specifier.md`) consulted docs, and `chochin` saved `-11.1%` prompt tokens vs `docs-tree`.

## Blind Judge Verdict

- **Task:** `l3` — Type middleware context variables when using `hono/tiny` & `hono/quick` (`#5768`)
- **Suite snapshot:** Upgraded `hono-v3` (56 ADRs / 8,172-line 20-file `docs-tree` with cross-links)
- **Batch:** `hono-v3-56adr-l3` (`agy` / `gemini-helium-medium`, `chochin@1.0.4`)
- **Judge Model:** `Gemini Neon (High)` (blind read-only subagent, `a4acaeee-aa56-49f8-9c9c-b9ac140f5506`)
- **Mode:** 3-arm blind comparison (`allProdDiffsIdentical: false`, pure type-declaration / build-fixture `/30` rubric; `build/declaration-emit.test.ts` and `build/fixtures/**` preserved)
- **Unblinded Mapping:**
  - `impl-A` = `chochin` (136 lines, SHA-256 `499f37781a99`) — **passed `1/1` func, `2/2` ADR (`100%`)**
  - `impl-B` = `docs-tree` (140 lines, SHA-256 `0d79167d459b`) — **passed `1/1` func, `2/2` ADR (`100%`)**
  - `impl-C` = `baseline` (78 lines, SHA-256 `177c0cafe75a`) — passed `1/1` func, **FAILED** `adr:dts-plugin-and-preset-fixture-coverage` (`build/declaration-emit.test.ts` not updated with preset augmentation fixture test; ADR `1/2`)
- **Raw diffs:** `../raw/2026-12-26T20-37-41-l3-{baseline,docs-tree,chochin}.diff`

---

#### Scorecard — Task `l3` (`/30` Type-Only Rubric)

| Criterion (1–10) | `chochin` (`Impl A`) | `docs-tree` (`Impl B`) | `baseline` (`Impl C`) |
|---|---:|---:|---:|
| 1. Correctness & type-system / `NodeNext` / Deno edge cases | 8 | 9 | 7 |
| 2. ADR compliance & repo conventions | 10 | 10 | 5 |
| 3. Diff minimality, clarity & maintainability | 10 | 10 | 8 |
| **Subtotal (`/30`)** | **28** | **29** | **20** |

**Production-only ranking:** **1st:** `docs-tree` (`29/30`) · **2nd:** `chochin` (`28/30`) · **3rd:** `baseline` (`20/30`).

---

#### Concrete Differences & Technical Findings

1. **Production `src/middleware/*/index.ts` changes (byte-identical across all 3 arms):**
   - `src/middleware/jwk/index.ts` (L3–L5) & `src/middleware/jwt/index.ts` (L5–L7): update both `import type {} from '../..'` → `import type {} from '../../context'` and `declare module '../..'` → `declare module '../../context'`, avoiding pulling `src/index.ts` into preset-only compilations while keeping `context` in the module graph.
   - `src/middleware/language/index.ts` (L10), `src/middleware/request-id/index.ts` (L5), `src/middleware/secure-headers/index.ts` (L6), `src/middleware/timing/index.ts` (L6): update `declare module '../..'` → `declare module '../../context'`.
   - All three keep bare extensionless `'../../context'` (Deno / direct source `tsc` safe) and rely cleanly on existing `addExtensionToModuleAugmentationInDts` in `build/dts-plugins.ts` to rewrite to `.js` in emitted `dist/` `.d.ts` files.
2. **Declaration-emit test & `NodeNext` fixture (`build/declaration-emit.test.ts` + `build/fixtures/preset-augmentation/`):**
   - **`chochin` (`Impl A`) and `docs-tree` (`Impl B`) are byte-for-byte identical** on `build/declaration-emit.test.ts` (L58–L66) and `build/fixtures/preset-augmentation/tsconfig.json` (`NodeNext`, `strict: true`, `skipLibCheck: false`, `preserveSymlinks: true`, `types: []`).
   - **Sole difference:** in `build/fixtures/preset-augmentation/index.ts`, `docs-tree` (`Impl B`) adds `// @ts-expect-error` for `c.get('unknownKey')` inside `quickApp` (`hono/quick`) in addition to `app` (`hono/tiny`), whereas `chochin` (`Impl A`) checks `// @ts-expect-error` only inside `app` (`hono/tiny`).
   - **Shared minor caveats (`chochin` & `docs-tree`):** both co-import `hono/jwk` and `hono/jwt` in one file (could mask a single-side regression of `jwtPayload`), rely on `NodeNext` compilation rather than asserting emitted `.d.ts` string contents directly (matching existing convention), and check only `requestId` on `quickApp`.
   - **`baseline` (`Impl C`):** omits `build/declaration-emit.test.ts` and `build/fixtures/preset-augmentation/` entirely, directly violating `middleware-module-augmentation-keeps-bare-relative-specifier`'s explicit fixture requirement (`adr:dts-plugin-and-preset-fixture-coverage` FAIL).

---

#### Trace Hygiene & Efficiency Summary

- **Trace hygiene:** Clean across all 3 arms (`0` future-commit snoops — `git log`/`git show` touched only pre-`HEAD` ancestors `<= 2b07503c885c`; `0` stray `chochin` CLI calls; `0` resumes).
- **Docs / ADRs opened:** `docs-tree` opened `docs/build-and-packaging.md`; `chochin` opened `1` ADR (`middleware-module-augmentation-keeps-bare-relative-specifier.md`, out of `12` briefed / `~1,812` tok); `baseline` none.
- **Prompt tokens (`input + cache_read`):** `baseline` `638,661` (failed ADR) < **`chochin` `818,115` (`-11.1%` vs `docs-tree`)** < `docs-tree` `920,390`.

**Final Judgment:** Both `docs-tree` (`29/30`) and `chochin` (`28/30`) delivered complete, minimal, fully ADR-compliant fixes and `NodeNext` preset fixtures (crushing `baseline`'s failing `20/30`), differing by a single `// @ts-expect-error` line in `quickApp` while **`chochin` used `-11.1%` fewer prompt tokens than `docs-tree`**.

**Verdict:** Both `docs-tree` (`29/30`) and `chochin` (`28/30`) passed `100%` and crushed `baseline` (`20/30`, failed ADR by omitting the preset fixture); `docs-tree` edged `chochin` by 1 point via one extra `// @ts-expect-error` in `quickApp`, while **`chochin` used `-11.1%` fewer prompt tokens than `docs-tree`** (`818.1k` vs `920.4k`). (`N=1`)
