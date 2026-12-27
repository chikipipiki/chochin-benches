# `e3` — Add `jwtPayload` to `ContextVariableMap` for `hono/jwk` (`#5747`)

← Back to [v1.0.4 (`hono-v2`) Summary](../RESULTS.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v2-e3-e5-v104-helium-med` · `N=1` · `resumes=0` · Reports: [2026-12-24T20-23-10-hono-v2.md](../2026-12-24T20-23-10-hono-v2.md) · [JSON](../2026-12-24T20-23-10-hono-v2.json) · Raw: `../raw/2026-12-24T20-22-04-e3-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`tsc --strict`, `#5747`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 367,033 | **286,224** | 405,106 | +41.5% | +10.4% |
| **Uncached `input_tokens`** | 56,117 | **46,999** | 85,621 | +82.2% | +52.6% |
| **`cache_read_tokens`** | 310,916 | **239,225** | 319,485 | +33.5% | +2.8% |
| **Total tokens** | 64,270 | **52,848** | 91,854 | +73.8% | +42.9% |
| **`output_tokens` (`thinking`)** | 8,153 (4,615) | **5,849 (2,504)** | 6,233 (2,889) | +6.6% | -23.6% |
| **Steps / Tools** | 14 / 28 | **11 / 24** | 14 / 29 | +3 / +5 | 0 / +1 |
| **Duration** *(wall)* | 51s | **38s** | 45s | +17.0% | -12.2% |
| **Docs / ADRs opened** | none | 2 (`architecture.md`, `middleware.md`) | 1 (`middleware-module-augmentation-keeps-bare-relative-specifier` via `chochin show`; 10 briefed, 1,409 est. tok) | — | — |

## Diff & Trace Audit

- **Code:**
  - `chochin` and `docs-tree` produced **byte-for-byte identical** `src/middleware/jwk/index.ts` (`import type {} from '../..'` + `declare module '../..' { interface ContextVariableMap { jwtPayload: unknown } }`), keeping `hono/jwk` completely isolated from sibling middlewares.
  - `baseline` added `import type { JwtVariables } from '../jwt/jwt'` and `interface ContextVariableMap extends JwtVariables<unknown> {}` — directly violating `middlewares-stay-isolated-and-named` (cross-middleware import), emitting a transitive `.d.ts` dependency into `../jwt/jwt`, and risking `TS2320` interface-extension conflicts when co-imported with `hono/jwt`.
  - All three added a standalone `NodeNext` fixture under `build/fixtures/` and wired it into `build/declaration-emit.test.ts` (required by `middleware-module-augmentation-keeps-bare-relative-specifier`). `chochin` named its directory `build/fixtures/module-augmentation-jwk/` with a brief explanatory comment; `docs-tree` named its `build/fixtures/jwk-module-augmentation/` and also added `import 'hono/jwk'` to the combined `build/fixtures/module-augmentation/index.ts` (testing co-import compatibility at a minor regression-masking trade-off for `hono/jwt`).
- **Tests (unsolicited):** None — `build/declaration-emit.test.ts` and `build/fixtures/**` are ADR-required and were kept for blind judging.
- **Trace hygiene:** No future-commit snooping. `baseline` ran `git log -n 3 -p src/middleware/jwt/index.ts` and `git log -n 2 -p build/fixtures/module-augmentation/index.ts` on pre-cutoff history to infer conventions. `chochin` ran `chochin search "ContextVariableMap"` and `chochin show middleware-module-augmentation-keeps-bare-relative-specifier` (2 extra CLI turns contributing to the higher prompt-token total vs `docs-tree`).

## Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized diffs; ADR-required `build/declaration-emit.test.ts` and `build/fixtures/**` retained).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & type/declaration-emit edge cases | 6 | 10 | 9 |
| Performance / build-emit overhead | — | — | — |
| ADR compliance & repo conventions | 4 | 10 | 10 |
| Diff minimality, clarity & maintainability | 6 | 9 | 10 |
| **Production-only subtotal** | **16 / 30** | **29 / 30** | **29 / 30** |

- **Production-only ranking:** **1st (tie):** `chochin` & `docs-tree` (`29/30`) · **3rd:** `baseline` (`16/30`)
- **Takeaway:** `chochin` and `docs-tree` tied for 1st with byte-for-byte identical, self-contained `src/middleware/jwk/index.ts` and minor opposing fixture trade-offs (`docs-tree` tested `hono/jwk` + `hono/jwt` co-import; `chochin` used cleaner fixture naming and comments without altering existing `hono/jwt` fixture isolation). `baseline` finished well behind due to its cross-middleware `../jwt/jwt` import violating `middlewares-stay-isolated-and-named` and risking `TS2320` co-import errors.

**Verdict:** `chochin` and `docs-tree` tied 1st on production quality (`29/30` vs `baseline` `16/30` — clear ADR compliance lift); `docs-tree` was cheapest/fastest (`286k`, `38s`), while `chochin` (`405k`, `45s`) was faster than `baseline` (`51s`) at `+41.5%` prompt tokens vs `docs-tree`. (`N=1`)
