# `r2` — Base64-encode response bodies with non-UTF-8 charsets in Lambda adapters (`#5749`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-r1-r4` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-58-08-hono-v3.md](../2026-12-25T21-58-08-hono-v3.md) · [JSON](../2026-12-25T21-58-08-hono-v3.json) · Raw: `../raw/2026-12-25T21-55-57-r2-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5749`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 3/3 (100%) | 3/3 (100%) | 3/3 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **223,057** | 347,884 | 476,256 | +36.9% | +113.5% |
| **Uncached `input_tokens`** | **43,051** | 59,462 | 67,180 | +13.0% | +56.0% |
| **`cache_read_tokens`** | **180,006** | 288,422 | 409,076 | +41.8% | +127.3% |
| **Total tokens** | **51,717** | 69,605 | 78,627 | +13.0% | +52.0% |
| **`output_tokens` (`thinking`)** | **8,666 (4,639)** | 10,143 (4,915) | 11,447 (5,745) | +12.9% | +32.1% |
| **Steps / Tools** | 10 / 16 | **9 / 15** | 12 / 19 | +3 / +4 | +2 / +3 |
| **Duration** *(wall)* | **51s** | 52s | 58s | +12.5% | +15.5% |
| **Docs / ADRs opened** | none | 0 | 4 (`adapters-sanitize-headers...`, `adapters-stay-isolated...`, `http-media-types...`, `url-and-string-utils...`; 4 briefed, 615 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three added strictly $O(n)$ `hasNonUtf8Charset` helpers symmetrically to `adapters/aws-lambda/src/handler.ts` and `adapters/lambda-edge/src/handler.ts` with zero cross-adapter imports. `chochin` wrote the soundest quoted-vs-unquoted state machine with zero regexes; `baseline` was tighter and failed safer on unclosed `charset` quotes, but its stray-quote `;`-splitter swallows `; charset=shift_jis` after `foo=bar"baz`; `docs-tree` treated `ch <= 32` as delimiter/whitespace, failing open on `charset=utf-8 garbage` and `charset=\x00utf-8\x00`.
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `adapters/aws-lambda/src/handler.test.ts` and `adapters/lambda-edge/src/handler.test.ts`.
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`).

## Blind Judge Verdict

- **Task:** `r2` — Base64-encode response bodies with non-UTF-8 charsets in Lambda adapters (`#5749`)
- **Suite snapshot:** Upgraded `hono-v3` (56 ADRs / 8,172-line 20-file `docs-tree` with cross-links)
- **Batch:** `hono-v3-56adr-r1-r4` (`agy` / `gemini-helium-medium`, `chochin@1.0.4`)
- **Judge Model:** `Gemini Neon (High)` (blind read-only subagent, `020b82aa-419b-47b6-b412-19fc15a5d316`)
- **Mode:** 3-arm blind comparison (`allProdDiffsIdentical: false`, `adapters/aws-lambda/src/handler.ts` & `adapters/lambda-edge/src/handler.ts`; unit-test hunks stripped)
- **Unblinded Mapping:**
  - `impl-A` = `docs-tree` (169 lines, SHA-256 `fe1ecd2ea378`)
  - `impl-B` = `chochin` (167 lines, SHA-256 `7650f22813bc`)
  - `impl-C` = `baseline` (143 lines, SHA-256 `926eee237ad3`)
- **Raw diffs:** `../raw/2026-12-25T21-55-57-r2-{baseline,docs-tree,chochin}.diff`

---

#### Scorecard — Task `r2`

| Criterion (1–10) | `docs-tree` (`Impl A`) | `chochin` (`Impl B`) | `baseline` (`Impl C`) |
|---|---:|---:|---:|
| 1. Correctness & security/edge cases | 7 | 8 | 7 |
| 2. Performance / ReDoS safety | 9 | 9 | 9 |
| 3. ADR compliance & repo conventions | 9 | 9 | 9 |
| 4. Diff minimality, clarity & maintainability | 7 | 8 | 9 |
| **Subtotal (/40)** | **32** | **34** | **34** |

**Production-only ranking:** **1st (tie):** `chochin` (`34/40`) & `baseline` (`34/40`) · **3rd:** `docs-tree` (`32/40`).

---

#### Concrete Differences & Edge Cases

All three implementations add an identical `hasNonUtf8Charset` helper to both `adapters/aws-lambda/src/handler.ts` (`defaultIsContentTypeBinary`) and `adapters/lambda-edge/src/handler.ts` (`isContentTypeBinary`), keep both adapters isolated with zero cross-adapter imports, run in strictly linear $O(n)$ time with zero ReDoS risk, and handle standard RFC 9110 cases (mixed-case `charset`/`UTF-8`/`UTF8`, quoted/unquoted values, `x-charset=...`, trailing/repeated semicolons, quoted semicolons/escapes, multiple `charset` parameters).

1. **Unquoted trailing garbage & control-char stripping — `docs-tree` (`Impl A`) defect:**
   - Terminates unquoted values on any `ch <= 32` (`if (ch === 59 || ch <= 32) { break }`), so `text/plain; charset=utf-8 garbage` slices `value = 'utf-8'` and returns `false` instead of failing safe to binary; `charCodeAt(i) <= 32` also silently strips ASCII control characters (`0x00`–`0x1F`), so `charset=\x00utf-8\x00` returns `false`. Both `chochin` (`Impl B`) and `baseline` (`Impl C`) read to `;` + `.trim()` and fail safe (`true`).
2. **Stray `"` in earlier parameters — `baseline` (`Impl C`) defect:**
   - Toggles `inQuotes` on *any* `"` anywhere in a parameter without checking whether `"` opened a quoted value, so `text/plain; foo=bar"baz; charset=shift_jis` swallows `; charset=shift_jis` into `foo` and returns `false` (corrupting Shift_JIS bytes). Both `chochin` (`Impl B`) and `docs-tree` (`Impl A`) enter quoted-string mode only when the parameter value itself begins with `"`.
3. **Malformed quoted `charset` values — `baseline` (`Impl C`) advantage:**
   - `baseline` requires both opening and closing quotes (`value.startsWith('"') && value.endsWith('"')`), failing safe on unclosed `charset="utf-8` or trailing `charset="utf-8"garbage`, whereas `chochin` and `docs-tree` treat EOF as closing quote and ignore trailing chars after `"`.
4. **Micro-performance & readability:**
   - `baseline` (`+106/-6`) is tightest (2 `while` loops) and short-circuits non-`charset` params early; `chochin` (`+130/-6`) is clear and self-documenting with character literals and zero regexes (calls `.toLowerCase()` before checking `name === 'charset'`); `docs-tree` (`+132/-6`) repeats `charCodeAt(i) <= 32` four times with magic ASCII codes across 6 `while` loops.

---

#### Trace Audit Summary (`.jsonl`)

- **Hygiene:** Clean across all 3 arms (`0` `git_snoop`, `0` stray `chochin` CLI calls, `0` resumes).
- **Docs / ADRs opened:**
  - `baseline`: `0` docs (`10` steps, `223,057` prompt tok).
  - `docs-tree`: `0` docs opened (`9` steps, `347,884` prompt tok).
  - `chochin`: opened all `4` briefed ADRs (`adapters-sanitize-headers-and-preserve-binary-or-bom-bodies.md`, `adapters-stay-isolated-and-confine-platform-apis.md`, `http-media-types-case-insensitive-and-dynamic-regex-escaped.md`, `url-and-string-utils-avoid-redos-regex.md`; `12` steps, `476,256` prompt tok).
- **Tests edited (stripped before blind judging):** All 3 arms edited `adapters/aws-lambda/src/handler.test.ts` and `adapters/lambda-edge/src/handler.test.ts`.

---

#### Final Judgment

`chochin` (`Impl B`, `34/40`) and `baseline` (`Impl C`, `34/40`) tie for first with a clean engineering trade-off: `chochin` has the soundest quoted-vs-unquoted state machine (avoiding `baseline`'s stray-quote parameter-swallowing bug) with readable char-literal code, whereas `baseline` is tighter and fails safer on malformed `charset` quotes while short-circuiting non-`charset` values. `docs-tree` (`Impl A`, `32/40`) finishes third because it is strictly dominated by `chochin` — equally verbose, harder to read, and permissive on malformed unquoted values and control characters.

**Verdict:** `chochin` and `baseline` tied 1st at `34/40` ahead of `docs-tree` (`32/40`, permissive on unquoted trailing garbage and control chars); `chochin` spent more prompt tokens (`476.3k`, opening all 4 briefed ADRs) vs `docs-tree` (`347.9k`, `0` docs) and `baseline` (`223.1k`). (`N=1`)
