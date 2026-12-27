# `e6` — Prevent SSG from writing through symlinks outside `outDir` (`#5757`)

← Back to [v1.0.4 (`hono-v2`) Summary](../RESULTS.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v2-e1-e6-v104-helium-med` · `N=1` · `resumes=0` · Reports: [2026-12-24T20-41-43-hono-v2.md](../2026-12-24T20-41-43-hono-v2.md) · [JSON](../2026-12-24T20-41-43-hono-v2.json) · Raw: `../raw/2026-12-24T20-39-59-e6-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5757`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 707,942 | **607,773** | 826,079 | +35.9% | +16.7% |
| **Uncached `input_tokens`** | **70,877** | 72,994 | 82,312 | +12.8% | +16.1% |
| **`cache_read_tokens`** | 637,065 | **534,779** | 743,767 | +39.1% | +16.7% |
| **Total tokens** | **87,841** | 89,010 | 98,619 | +10.8% | +12.3% |
| **`output_tokens` (`thinking`)** | 16,964 (9,459) | **16,016 (8,966)** | 16,307 (9,405) | +1.8% | -3.9% |
| **Steps / Tools** | 18 / 34 | **16** / 33 | 20 / **30** | +4 / -3 | +2 / -4 |
| **Duration** *(wall)* | 92s | **82s** | 97s | +19.2% | +5.2% |
| **Docs / ADRs opened** | none | 4 (`architecture.md`, `helpers.md`, `adapters.md`, `utils-and-security.md`) | 0 (6 briefed, 808 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three extended `FileSystemModule.realpath?`, ran the symlink containment check before `fsModule.mkdir`/`writeFile`, stayed free of `node:*` in `src/helper/ssg/`, and wired `realpath` into `adapters/ant`, `adapters/bun`, and `adapters/deno`.
  - `docs-tree` colocated `resolveRealPath` + `ensureRealPathWithinOutDir` in `src/helper/ssg/utils.ts` with fail-closed POSIX-root-safe ancestor walk-up, cross-realm `ENOENT`/`NotFound` detection, clean error formatting without host-path leakage, and `Deno.realPath` added to `adapters/deno/src/deno.d.ts`.
  - `baseline` put `ensureRealPathWithinOutDir` in `src/helper/ssg/ssg.ts` and updated `adapters/deno/src/deno.d.ts`, minimizing syscalls on common writes, but `dirname(current) || '.'` jumps from `'/foo'` to `'.'` and fails open (`return`) if the walk-up hits root without lexically matching `normalizedOutDir`.
  - `chochin` wrote a clean parallelized `Promise.all` + fail-closed `resolveRealPath` in `src/helper/ssg/utils.ts`, but **omitted `Deno.realPath` from `adapters/deno/src/deno.d.ts`** (breaking `@hono/deno` TypeScript compilation) and used `error instanceof Error` in `isPathMissingError`.
- **Tests (unsolicited):** All three modified `src/helper/ssg/ssg.test.tsx` (and `chochin` also added `src/helper/ssg/utils.test.ts`), stripped before blind judging.
- **Trace hygiene:** No `git log`/`git show` snooping in any arm. `chochin` made `0` `chochin` CLI calls and opened `0` full ADR files after receiving `6` briefed summaries.

## Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized production-only diffs; unsolicited test hunks stripped).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 6 | 8 | 6 |
| Performance / ReDoS safety | 9 | 8 | 9 |
| ADR compliance & repo conventions | 8 | 9 | 6 |
| Diff minimality, clarity & maintainability | 8 | 9 | 8 |
| **Production-only subtotal** | **31 / 40** | **34 / 40** | **29 / 40** |

- **Production-only ranking:** **1st:** `docs-tree` (`34/40`) · **2nd:** `baseline` (`31/40`) · **3rd:** `chochin` (`29/40`)
- **Takeaway:** `docs-tree` won cleanly with complete Deno ambient typing (`deno.d.ts`), fail-closed POSIX-root resolution, and clean error formatting. `baseline` edged `chochin` for 2nd despite a fail-open root walk-up bug because `chochin` omitted `Deno.realPath` from `adapters/deno/src/deno.d.ts` (a real compile break for `@hono/deno`).

**Verdict:** `docs-tree` won on both production quality (`34/40`) and cost (`608k`, `82s`); `baseline` was 2nd (`31/40`, `708k`); `chochin` (`29/40`, `826k`) had cleaner `resolveRealPath` logic than `baseline` but missed `adapters/deno/src/deno.d.ts`. (`N=1`)
