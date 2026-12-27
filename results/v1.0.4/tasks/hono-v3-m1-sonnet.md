# `m1` (Sonnet-medium) — Accept only canonical base64 signatures in signed cookies (`#5796`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `claude-sonnet-5-5-medium` · Batch: `hono-v3-m1-m2-v104-sonnet55med` · `N=1` · `resumes=0` (an earlier attempt failed on sandbox before any job ran; not a quota resume) · Reports: [2026-12-25T23-00-27-hono-v3.md](../2026-12-25T23-00-27-hono-v3.md) · [JSON](../2026-12-25T23-00-27-hono-v3.json) · Raw: `../raw/2026-12-25T22-59-26-m1-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 134,308 | 126,877 | **81,842** | -35.5% | -39.1% |
| **Uncached `input_tokens`** | **14,284** | 22,614 | 17,582 | -22.3% | +23.1% |
| **`cache_read_tokens`** | 120,024 | 104,263 | **64,260** | -38.4% | -46.5% |
| **Total tokens** | **17,171** | 24,919 | 18,699 | -25.0% | +8.9% |
| **`output_tokens` (`thinking`)** | 2,887 (0) | 2,305 (0) | 1,117 (0) | -51.5% | -61.3% |
| **Steps / Tools** | 7 / 6 | 5 / 5 | 4 / 4 | -1 / -1 | -3 / -2 |
| **Duration** *(wall)* | 27.8s | 22.3s | **13.8s** | -37.9% | -50.2% |
| **Docs / ADRs opened** | none | 0 | 0 (6 briefed, 735 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three arms used `btoa(signatureBinStr) !== base64Signature` in `src/utils/cookie.ts`; `chochin` placed the guard after the `Uint8Array` copy loop instead of failing fast beforehand.
- **Tests (agent-written, stripped before judging):** `baseline` created and left an untracked `src/utils/nc.test.ts`; `docs-tree` edited `src/utils/cookie.test.ts`; `chochin` edited none. All arms ran scoped `vitest`; `chochin`/`docs-tree` also ran `tsc --noEmit`.
- **Trace hygiene:** Clean (`git_snoop=0`, only `git diff` on own edit in `docs-tree`; `0` stray `chochin` CLI calls). `docs-tree` opened `0` files under `docs/`; `chochin` opened `0` ADR files (6 briefed via hook).

## Blind Judge Verdict

- **Task:** `m1` — Accept only canonical base64 signatures in signed cookies (`#5796`)
- **Batch:** `hono-v3-m1-m2-v104-sonnet55med` (`agy` / `claude-sonnet-5-5-medium`, `chochin@1.0.4`, `resumes=0`)
- **Judge Model:** `pro` tier (blind read-only `research` subagent, `e2ca77d5-71ab-495b-8677-ddb58710daee`)
- **Mode:** Three-way (`allProdDiffsIdentical: false`; unit-test hunks stripped)
- **Unblinded Mapping:** `impl-A` = `docs-tree` (`c508eae3088c`), `impl-B` = `chochin` (`dab788ac9a9a`), `impl-C` = `baseline` (`aceb007f836f`)
- **Stripped tests:** `docs-tree` → `src/utils/cookie.test.ts`; `baseline` → untracked `src/utils/nc.test.ts`; `chochin` → none
- **Raw diffs:** `../raw/2026-12-25T22-59-26-m1-{baseline,docs-tree,chochin}.diff`

#### Scorecard (unblinded)

| Criterion | `baseline` (C) | `docs-tree` (A) | `chochin` (B) |
|---|---:|---:|---:|
| Correctness & security/edge cases | 10 | 10 | 10 |
| Performance / ReDoS safety | 9 | 9 | 8 |
| ADR compliance & conventions | 10 | 10 | 10 |
| Diff minimality & clarity | 10 | 10 | 9 |
| **Subtotal** | **39 / 40** | **39 / 40** | **37 / 40** |

**Ranking:** 1st (tie) `baseline` & `docs-tree` 39/40 · 3rd `chochin` 37/40.

#### Full judge verdict (verbatim)

| Criterion (1–10) | Impl A | Impl B | Impl C |
|---|---:|---:|---:|
| 1. Correctness & security/edge cases | 10 | 10 | 10 |
| 2. Performance / ReDoS safety | 9 | 8 | 9 |
| 3. ADR compliance & repo conventions | 10 | 10 | 10 |
| 4. Diff minimality, clarity & maintainability | 10 | 9 | 10 |
| **Subtotal (/40)** | **39** | **37** | **39** |

All three diffs insert the exact same 3-line guard (`if (btoa(signatureBinStr) !== base64Signature) { return false }`) inside `verifySignature`'s `try` block, modifying no other lines in `src/utils/cookie.ts`.

1. **Placement / fail-fast work (A & C vs. B):**
   - **Impl A** (`@@ -66,6 +66,10 @@`) and **Impl C** (`@@ -66,6 +66,10 @@`) validate immediately after `const signatureBinStr = atob(base64Signature)` and *before* allocating `new Uint8Array(signatureBinStr.length)` and running the `charCodeAt` loop.
   - **Impl B** (`@@ -70,6 +70,10 @@`) places the same guard *after* the `for` loop populates `signature` and immediately before `crypto.subtle.verify(...)`. On rejected non-canonical inputs, B performs an avoidable `Uint8Array` allocation and byte-copy loop. On valid canonical signatures, all three do identical work.
   - **Shared:** zero regexes; linear `atob`/`btoa` round-trip; no secret-dependent timing leak (compares only attacker-supplied input against its own re-encoding).
2. **Comment clarity:** A `// reject non-canonical base64 spellings (e.g. nonzero unused trailing bits)`; C `// reject non-canonical base64 spellings of the same bytes`; B `// reject non-canonical base64 spellings (unused trailing bits)` — minor nit: reads narrower than what the round-trip enforces (also rejects missing padding / whitespace).
3. **Correctness & ADR compliance (all tied):** `btoa(atob(s)) === s` iff canonical RFC 4648; invalid chars throw into `catch { return false }`. All preserve `signedData(name, value)` binding, add no imports/state, use only Web Standard `btoa` (`signed-cookies-bind-cookie-name-in-mac-input`, `utils-layer-stays-leaf-and-stateless`, `zero-runtime-dependencies-web-standards`).

*Judge caveat:* `ls` on the scratch dir was sandbox-denied; ADRs read directly via `task-spec.ts` `expectedAdrs`.

**Ranking:** 1. Impl A & Impl C (tie) — 39/40 · 3. Impl B — 37/40.

**Final judgment:** A and C tie for first, failing fast before allocating `signature`, with equally accurate comments. B is functionally identical and equally ADR-compliant, trailing narrowly because it checks after the allocation/copy loop and uses a slightly narrower comment.

**Verdict:** All arms passed `100%` (`39 / 39 / 37` blind quality — cosmetic placement difference); `chochin` finished cheapest and fastest (`81.8k`, `4` steps, `13.8s` — `-35.5%` vs `docs-tree`, `-39.1%` vs `baseline`). (`N=1`, `claude-sonnet-5-5-medium`)
