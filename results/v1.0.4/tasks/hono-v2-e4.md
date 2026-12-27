# `e4` — Base64-encode response bodies with non-UTF-8 charsets in Lambda adapters (`#5749`)

← Back to [v1.0.4 (`hono-v2`) Summary](../RESULTS.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v2-e2-e4-v104-helium-med` · `N=1` · `resumes=0` · Reports: [2026-12-24T21-00-54-hono-v2.md](../2026-12-24T21-00-54-hono-v2.md) · [JSON](../2026-12-24T21-00-54-hono-v2.json) · Raw: `../raw/2026-12-24T20-59-33-e4-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5749`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | 551,467 | **506,103** | 846,026 | +67.2% | +53.4% |
| **Uncached `input_tokens`** | 73,009 | **66,731** | 86,026 | +28.9% | +17.8% |
| **`cache_read_tokens`** | 478,458 | **439,372** | 760,000 | +73.0% | +58.8% |
| **Total tokens** | 82,341 | **76,713** | 96,361 | +25.6% | +17.0% |
| **`output_tokens` (`thinking`)** | **9,332 (3,152)** | 9,982 (3,471) | 10,335 (4,750) | +3.5% | +10.7% |
| **Steps / Tools** | 16 / **22** | **14** / 24 | 21 / 27 | +7 / +3 | +5 / +5 |
| **Duration** *(wall)* | 60s | **55s** | 66s | +19.9% | +11.1% |
| **Docs / ADRs opened** | none | 3 (`architecture.md`, `adapters.md`, `utils-and-security.md`) | 3 (`adapters-sanitize-headers-and-preserve-binary-or-bom-bodies.md`, `adapters-stay-isolated-and-confine-platform-apis.md`, `http-media-types-case-insensitive-and-dynamic-regex-escaped.md`; 3 briefed, 411 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three updated both `adapters/aws-lambda/src/handler.ts` and `adapters/lambda-edge/src/handler.ts` with 100% parity and zero cross-adapter imports.
  - `chochin` and `baseline` wrote clean, minimal, $O(n)$ ReDoS-safe regex guards (`;\s*charset\s*=\s*(?:"([^"]*)"|([^;\s]*))` vs `([^;\s]+)`) after the media-type check (`baseline` holds a slight fail-safe edge on `charset=; charset=shift_jis` and `charset=" utf-8 "`).
  - `docs-tree` pulled `utils-and-security.md` (which covers `src/utils/**` regex avoidance) and hand-rolled a duplicated 58-line manual `hasNonUtf8Charset` parser in both adapters — introducing a **critical unconditional infinite loop (DoS)** (`if (i >= len || contentType[i] === ';') continue` inside `while (i !== -1)`) on any `Content-Type` with a trailing semicolon or valueless parameter (including `"text/plain; charset=utf-8;"` and `"image/png;"`).
- **Tests (unsolicited):** All three modified `adapters/aws-lambda/src/handler.test.ts` and `adapters/lambda-edge/src/handler.test.ts` despite the implementation-only prompt (stripped before blind judging).
- **Trace hygiene:** No `git log`/`git show` snooping; `0` `chochin` CLI calls (`chochin` opened all 3 briefed ADRs directly via `read_file`). `chochin`'s `21` steps (`846k` prompt tok) were driven by 4 early turns locating `adapters/` (trying `src/adapter/` first, whereas `docs-tree` had `architecture.md`) plus 6 turns working around Vitest config to run unsolicited tests (where `docs-tree` switched to a 1-line `node` check after 3 attempts).

## Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized production-only diffs; unsolicited test hunks stripped).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & security/edge cases | 7 | 3 | 7 |
| Performance / ReDoS safety | 9 | 2 | 9 |
| ADR compliance & repo conventions | 9 | 7 | 9 |
| Diff minimality, clarity & maintainability | 9 | 5 | 9 |
| **Production-only subtotal** | **34 / 40** | **17 / 40** | **34 / 40** |

- **Production-only ranking:** **1st (tie):** `baseline` & `chochin` (`34/40` each; slight practical fail-safe edge to `baseline`) · **3rd:** `docs-tree` (`17/40` — production blocker)
- **Takeaway:** `chochin` and `baseline` tied for 1st with clean, minimal, $O(n)$ ReDoS-safe fixes, while `docs-tree`'s hand-rolled parser shipped an unconditional infinite loop DoS on any trailing semicolon (`"text/plain; charset=utf-8;"`, `"image/png;"`).

**Verdict:** `chochin` and `baseline` tied 1st (`34/40`) while `docs-tree` shipped an infinite-loop DoS (`17/40`); `docs-tree` was cheapest (`506k`), `baseline` `551k`, and `chochin` `846k` (extra directory discovery + unsolicited Vitest retries). (`N=1`)
