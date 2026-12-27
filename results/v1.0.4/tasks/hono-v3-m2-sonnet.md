# `m2` (Sonnet-medium) — Strip `Expect` and `Connection` headers from proxied requests (`#5767`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `claude-sonnet-5-5-medium` · Batch: `hono-v3-m1-m2-v104-sonnet55med` · `N=1` · `resumes=0` · Reports: [2026-12-25T23-00-27-hono-v3.md](../2026-12-25T23-00-27-hono-v3.md) · [JSON](../2026-12-25T23-00-27-hono-v3.json) · Raw: `../raw/2026-12-25T22-59-26-m2-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 102,151 | 72,435 | **64,471** | -11.0% | -36.9% |
| **Uncached `input_tokens`** | **16,703** | 20,653 | 19,725 | -4.5% | +18.1% |
| **`cache_read_tokens`** | 85,448 | 51,782 | **44,746** | -13.6% | -47.6% |
| **Total tokens** | **18,044** | 21,653 | 20,710 | -4.4% | +14.8% |
| **`output_tokens` (`thinking`)** | 1,341 (0) | 1,000 (0) | 985 (0) | -1.5% | -26.5% |
| **Steps / Tools** | 5 / 4 | 3 / 2 | 3 / 3 | 0 / +1 | -2 / -1 |
| **Duration** *(wall)* | 16.7s | 12.7s | **12.1s** | -4.2% | -27.5% |
| **Docs / ADRs opened** | none | 0 | 0 (4 briefed, 557 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** `baseline` and `chochin` produced byte-identical diffs (`40/40` tie); `docs-tree` edited via `perl -0pi`, injecting CRLF on 3 lines (`35/40`).
- **Tests (agent-written, stripped before judging):** No arm edited repo test files (`baseline` wrote a throwaway `/tmp/t.test.ts`). All arms ran scoped `vitest`.
- **Trace hygiene:** Clean (`git_snoop=0`, `0` stray `chochin` CLI calls). `docs-tree` opened `0` files under `docs/`; `chochin` opened `0` ADR files (4 briefed via hook).

## Blind Judge Verdict

- **Task:** `m2` — Strip `Expect` and `Connection` headers from proxied requests (`#5767`)
- **Batch:** `hono-v3-m1-m2-v104-sonnet55med` (`agy` / `claude-sonnet-5-5-medium`, `chochin@1.0.4`, `resumes=0`)
- **Judge Model:** `pro` tier (blind read-only `research` subagent, `f2d72eb0-74bc-4c60-bb4c-c7138e09e800`)
- **Mode:** Three-way (`allProdDiffsIdentical: false` — `baseline` and `chochin` byte-identical `5dd77db4450a`; `docs-tree` `9926b6fcf6b5` differs only by CRLF line endings)
- **Unblinded Mapping:** `impl-A` = `chochin`, `impl-B` = `docs-tree`, `impl-C` = `baseline`
- **Stripped tests:** none (no arm edited tests)
- **Raw diffs:** `../raw/2026-12-25T22-59-26-m2-{baseline,docs-tree,chochin}.diff`

#### Scorecard (unblinded)

| Criterion | `baseline` (C) | `docs-tree` (B) | `chochin` (A) |
|---|---:|---:|---:|
| Correctness & security/edge cases | 10 | 10 | 10 |
| Performance / ReDoS safety | 10 | 10 | 10 |
| ADR compliance & conventions | 10 | 8 | 10 |
| Diff minimality & clarity | 10 | 7 | 10 |
| **Subtotal** | **40 / 40** | **35 / 40** | **40 / 40** |

**Ranking:** 1st (tie) `baseline` & `chochin` 40/40 · 3rd `docs-tree` 35/40 (mixed CRLF/LF via `perl -0pi`, rewrote untouched `accept-encoding` line).

#### Full judge verdict (verbatim)

| Criterion | Impl A | Impl B | Impl C |
| --- | :---: | :---: | :---: |
| 1. Correctness & security/edge cases | 10 | 10 | 10 |
| 2. Performance / ReDoS safety | 10 | 10 | 10 |
| 3. ADR compliance & repo conventions | 10 | 8 | 10 |
| 4. Diff minimality, clarity & maintainability | 10 | 7 | 10 |
| **Subtotal (/40)** | **40** | **35** | **40** |

1. **A and C identical (`9c48bda3..59a89ce5`)** — both add only two LF-terminated lines at `@@ -173,6 +173,8 @@`: `+  req.headers.delete('expect')` / `+  req.headers.delete('connection')`. Zero churn.
2. **B: mixed CRLF/LF + spurious rewrite (`9c48bda3..85ff9c14`, `@@ -172,7 +172,9 @@`)** — `-  req.headers.delete('accept-encoding')` (LF) replaced by `+  req.headers.delete('accept-encoding')\r`, and both new lines end in `\r`. Surrounding context stays LF → mixed line endings and unnecessary blame churn on an untouched line (1 deletion, 3 insertions vs 2 insertions).
3. **Shared merits** — runtime behavior identical (case-insensitive `Headers.delete()` before `await (customFetch || fetch)(req)`, covering caller-supplied `headers` overrides); CRLF is a valid ECMAScript line terminator so no runtime penalty for B; no regex/imports; complies with `proxy-and-cookie-helpers-strip-hop-headers-and-enforce-prefixes` and `zero-runtime-dependencies-web-standards`.

*Judge caveat:* `ls` on the scratch dir was sandbox-denied; ADRs read directly via `task-spec.ts`.

**Ranking:** 1. Impl A & Impl C (tie) — 40/40 · 3. Impl B — 35/40.

**Final judgment:** A and C tie as byte-identical upstream-grade minimal fixes. B is functionally and architecturally equivalent but drops due to mixed CRLF/LF line endings and the needless rewrite of the untouched `accept-encoding` line.

**Verdict:** `chochin` and `baseline` tied 1st at `40/40` (`docs-tree` `35/40` on CRLF); `chochin` was cheapest and fastest (`64.5k`, `12.1s` — `-11.0%` vs `docs-tree`, `-36.9%` vs `baseline`). (`N=1`, `claude-sonnet-5-5-medium`)
