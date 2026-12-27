# `r3` — Add `jwtPayload` to `ContextVariableMap` for `hono/jwk` (`#5747`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-r1-r4` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-58-08-hono-v3.md](../2026-12-25T21-58-08-hono-v3.md) · [JSON](../2026-12-25T21-58-08-hono-v3.json) · Raw: `../raw/2026-12-25T21-55-57-r3-*.{diff,jsonl}`*

## Metrics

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

## Diff & Trace Audit

- **Code:** `chochin` and `docs-tree` wrote identical self-contained `declare module '../..' { interface ContextVariableMap { jwtPayload: unknown } }` blocks in `src/middleware/jwk/index.ts`, whereas `baseline` imported sibling internal `../jwt/jwt` (`import type { JwtVariables }`). **`chochin` was the only arm** that also added `import 'hono/jwk'` to the aggregate `build/fixtures/module-augmentation/index.ts` fixture to test `hono/jwk` + `hono/jwt` co-import under `NodeNext`, while matching the `module-augmentation-jwk/` naming convention (`docs-tree` inverted it to `jwk-module-augmentation/`).
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`). `chochin` spent 2 extra turns trying `pnpm run build` / `vp pack` before running `tsx` verification, and read multiple reference middlewares (briefing 15 ADRs, `~2,160` tok).

## Blind Judge Verdict

- **Task:** `r3` — Add `jwtPayload` to `ContextVariableMap` for `hono/jwk` (`#5747`)
- **Suite snapshot:** Upgraded `hono-v3` (56 ADRs / 8,172-line 20-file `docs-tree` with cross-links)
- **Batch:** `hono-v3-56adr-r1-r4` (`agy` / `gemini-helium-medium`, `chochin@1.0.4`)
- **Judge Model:** `Gemini Neon (High)` (blind read-only subagent, `65a77d16-d966-41b8-813b-6d795c6c0672`)
- **Mode:** 3-arm blind comparison, pure type-declaration / build-fixture `/30` rubric (`build/declaration-emit.test.ts` and `build/fixtures/**` preserved as ADR-required build fixtures)
- **Unblinded Mapping:**
  - `impl-A` = `chochin` (64 lines, SHA-256 `8cabb9bf44d7`)
  - `impl-B` = `docs-tree` (56 lines, SHA-256 `0485b19706d7`)
  - `impl-C` = `baseline` (54 lines, SHA-256 `8a43f85724f2`)
- **Raw diffs:** `../raw/2026-12-25T21-55-57-r3-{baseline,docs-tree,chochin}.diff`

---

#### Scorecard — Task `r3` (Pure Type-Declaration / Build Fixture — `/30`)

| Criterion (1–10) | `chochin` (`Impl A`) | `docs-tree` (`Impl B`) | `baseline` (`Impl C`) |
|---|---:|---:|---:|
| 1. Correctness & type/edge cases (`NodeNext` emit & `hono/jwt` co-import) | 9 | 8 | 9 |
| 2. ADR compliance & repo conventions | 10 | 8 | 7 |
| 3. Diff minimality, clarity & maintainability | 10 | 9 | 8 |
| **Subtotal (/30)** | **29** | **25** | **24** |

**Production-only ranking:** **1st:** `chochin` (`29/30`) · **2nd:** `docs-tree` (`25/30`) · **3rd:** `baseline` (`24/30`).

---

#### Concrete Differences & Edge Cases

1. **`ContextVariableMap` augmentation pattern (`src/middleware/jwk/index.ts`):**
   - **`chochin` (`Impl A`) & `docs-tree` (`Impl B`)** are byte-for-byte identical:
     ```ts
     export { jwk } from './jwk'
     import type {} from '../..'

     declare module '../..' {
       interface ContextVariableMap {
         jwtPayload: unknown
       }
     }
     ```
     Strictly obeys both `middleware-module-augmentation-keeps-bare-relative-specifier` and `middlewares-stay-isolated-and-named` with zero cross-middleware imports (emitted `.d.ts` independent of `hono/jwt`). Minor TypeScript edge case: declaring `jwtPayload: unknown` as an own property means downstream `declare module 'hono'` narrowing triggers TS2717 (while `new Hono<{ Variables: ... }>()` works normally).
   - **`baseline` (`Impl C`)** imports `import type { JwtVariables } from '../jwt/jwt'` and declares `interface ContextVariableMap extends JwtVariables<unknown> {}`. While `extends` avoids TS2717 on downstream `declare module` narrowing, importing sibling internal file `../jwt/jwt` introduces a compile-time and emitted-`.d.ts` dependency across sibling middlewares, violating the literal isolation rule in `middlewares-stay-isolated-and-named.md`.
2. **Co-import regression coverage with `hono/jwt` (`build/fixtures/module-augmentation/index.ts`):**
   - **`chochin` (`Impl A`)** is the **only** implementation that also adds `import 'hono/jwk'` to the aggregate `build/fixtures/module-augmentation/index.ts` fixture, verifying `hono/jwk` + `hono/jwt` co-import under `moduleResolution: NodeNext`.
   - Both `docs-tree` and `baseline` test standalone `hono/jwk` only.
3. **Standalone `NodeNext` fixture & naming (`build/declaration-emit.test.ts`, `build/fixtures/**`):**
   - `chochin` and `baseline` match the existing `build/fixtures/module-augmentation-jwk/` naming prefix; `docs-tree` inverts it to `build/fixtures/jwk-module-augmentation/`.

---

#### Trace Audit Summary (`.jsonl`)

- **Hygiene:** Clean across all 3 arms (`0` `git_snoop`, `0` stray `chochin` CLI calls, `0` resumes).
- **Docs / ADRs opened:**
  - `baseline`: `0` docs (`19` steps, `590,284` prompt tok).
  - `docs-tree`: `0` docs opened (`13` steps, `400,832` prompt tok).
  - `chochin`: `15` ADRs briefed (`~2,160` tok across reference middleware reads) and opened the exact 2 relevant ADRs (`middleware-module-augmentation-keeps-bare-relative-specifier.md` + `middlewares-stay-isolated-and-named.md`; `17` steps, `622,613` prompt tok — spent 2 extra turns attempting `pnpm run build` / `vp pack` before running `tsx` verification).

---

#### Final Judgment

`chochin` (`Impl A`, `29/30`) is the strongest submission because it strictly upholds both ADRs with zero cross-middleware coupling, matches the `module-augmentation-*` fixture convention, and is the only implementation that also updates `build/fixtures/module-augmentation/index.ts` to regression-test `hono/jwk` + `hono/jwt` co-import under `NodeNext`. `docs-tree` (`25/30`) preserves strict isolation but skips co-import fixture coverage and inverts the fixture prefix, while `baseline` (`24/30`) imports sibling internal file `../jwt/jwt` and also skips co-import fixture coverage.

**Verdict:** `chochin` won solo 1st (`29/30` vs `25/30` `docs-tree` vs `24/30` `baseline`) by honoring strict middleware isolation and adding `hono/jwk` + `hono/jwt` co-import `NodeNext` fixture coverage; `docs-tree` was cheapest (`400.8k`, `13` steps) vs `baseline` (`590.3k`) and `chochin` (`622.6k`). (`N=1`)
