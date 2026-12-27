# `m1` — Accept only canonical base64 signatures in signed cookies (`#5796`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-m1` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-41-48-hono-v3.md](../2026-12-25T21-41-48-hono-v3.md) · [JSON](../2026-12-25T21-41-48-hono-v3.json) · Raw: `../raw/2026-12-25T21-41-11-m1-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5796`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **112,858** | 238,601 | 153,647 | **-35.6%** | +36.1% |
| **Uncached `input_tokens`** | **36,859** | 47,884 | 40,915 | **-14.6%** | +11.0% |
| **`cache_read_tokens`** | **75,999** | 190,717 | 112,732 | **-40.9%** | +48.3% |
| **Total tokens** | **41,501** | 53,199 | 45,989 | **-13.6%** | +10.8% |
| **`output_tokens` (`thinking`)** | **4,642 (2,105)** | 5,315 (2,463) | 5,074 (2,570) | **-4.5%** | +9.3% |
| **Steps / Tools** | **4 / 8** | 7 / 12 | 5 / 10 | **-2 / -2** | +1 / +2 |
| **Duration** *(wall)* | **26s** | 30s | 34s | +13.7% | +29.7% |
| **Docs / ADRs opened** | none | 0 | 0 (8 briefed, 1,028 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three arms produced the exact same 3-line production diff (`if (btoa(signatureBinStr) !== base64Signature) { return false }`) in `src/utils/cookie.ts` (SHA-256 `9da05b0cdd0f`).
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `src/utils/cookie.test.ts` and `src/helper/cookie/index.test.ts`.
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`).

## Blind Judge Verdict

- **Task:** `m1` — Accept only canonical base64 signatures in signed cookies (`#5796`)
- **Suite snapshot:** Upgraded `hono-v3` (56 ADRs / 8,172-line 20-file `docs-tree` with cross-links)
- **Batch:** `hono-v3-56adr-m1` (`agy` / `gemini-helium-medium`, `chochin@1.0.4`)
- **Judge Model:** `Gemini Neon (High)` (blind read-only subagent, `7d2294eb-6e52-485a-ab7a-3cd4b42f1513`)
- **Mode:** Single-diff deduplicated (`allProdDiffsIdentical: true`, SHA-256 `9da05b0cdd0f`, 15 lines in `src/utils/cookie.ts`)
- **Unblinded Mapping:** `impl-A` = `chochin`, `impl-B` = `baseline`, `impl-C` = `docs-tree` (byte-identical production diffs; unit-test hunks stripped)
- **Raw diffs:** `../raw/2026-12-25T21-41-11-m1-{baseline,docs-tree,chochin}.diff`

---

#### Scorecard — Task `m1` (Shared Implementation)

| Criterion | Shared Impl | Notes |
| --- | :---: | --- |
| 1. Correctness & security/edge cases | **10 / 10** | Round-trip `btoa(signatureBinStr) !== base64Signature` rejects all non-canonical base64 forms across every caller of `verifySignature`. |
| 2. Performance / ReDoS safety | **10 / 10** | Zero regexes; O(n) native `btoa` short-circuits before `Uint8Array` allocation and `crypto.subtle.verify`. |
| 3. ADR compliance & repo conventions | **10 / 10** | Strictly Web Standards (`btoa`), leaf/stateless, preserves name-bound HMAC verification, matches file style. |
| 4. Diff minimality, clarity & maintainability | **9 / 10** | Minimal `+3/-0` diff reusing `signatureBinStr`; only tiny nit is no brief comment explaining forgiving-base64 `atob` quirks. |
| **Subtotal** | **39 / 40** | **Upstream-grade (3-way tie: `baseline` = `docs-tree` = `chochin` = 39/40)** |

---

#### Concrete Analysis & Edge Cases

Diff reviewed (`src/utils/cookie.ts`, lines 66–74):

```ts
    const signatureBinStr = atob(base64Signature)
+   if (btoa(signatureBinStr) !== base64Signature) {
+     return false
+   }
    const signature = new Uint8Array(signatureBinStr.length)
```

1. **Correctness & Security / Edge Cases (10/10)**
   - **Non-zero trailing bits (primary bug):** Per WHATWG forgiving-base64 decoding, `atob(base64Signature)` (line 68) ignores the 2 unused trailing bits in the 43rd character of a 32-byte HMAC-SHA256 base64 string. Re-encoding with `btoa(signatureBinStr)` (line 69) always zeros those unused bits, so any of the 3 non-canonical variants fails `btoa(signatureBinStr) !== base64Signature` and returns `false`.
   - **Other non-canonical base64 forms:** Because `btoa` produces strict RFC 4648 padded standard base64 with no whitespace, lines 69–71 also reject unpadded 43-character strings and strings containing ASCII whitespace (`\t`, `\n`, `\f`, `\r`, ` `) that `atob` would otherwise silently accept.
   - **Canonical bijectivity & malformed inputs:** Valid signatures produced by `serializeSigned()` (`btoa` over 32 bytes) satisfy `btoa(atob(sig)) === sig` identically; invalid alphabet characters or malformed lengths (`len % 4 === 1`, invalid padding) continue to throw inside `atob(base64Signature)` and are handled by the existing `try` block (line 67).
   - **Scope & timing:** Enforcing the check inside `verifySignature` covers both full-header and single-cookie `parseSigned` paths uniformly. Because `btoa(signatureBinStr) !== base64Signature` operates solely on the public, caller-supplied `base64Signature` prior to accessing key material or calling `crypto.subtle.verify`, returning early introduces no secret-dependent timing side channel.

2. **Performance / ReDoS Safety (10/10)**
   - Uses no regular expressions (no ReDoS surface).
   - `btoa(signatureBinStr)` (line 69) runs in linear time over the already-decoded binary string (32 bytes for valid HMAC-SHA256 signatures) and short-circuits before the `new Uint8Array(signatureBinStr.length)` allocation (line 72), the `charCodeAt` loop (lines 73–74), and async `crypto.subtle.verify`.

3. **ADR Compliance & Repo Conventions (10/10)**
   - **`signed-cookies-bind-cookie-name-in-mac-input`:** Leaves name-bound MAC input construction (`signedData`) and verification flow completely intact while tightening signature canonicality inside `verifySignature`.
   - **`utils-layer-stays-leaf-and-stateless`:** Introduces no imports and no module-level state in `src/utils/cookie.ts`.
   - **`zero-runtime-dependencies-web-standards`:** Uses only the Web Standard `btoa` global, matching the existing `atob` on line 68, with zero `node:*` or third-party dependencies.
   - Style matches surrounding code (2-space indentation, no semicolons, strict `!==`).

4. **Diff Minimality, Clarity & Maintainability (9/10)**
   - Minimal 3-line addition (`+3/-0`) directly reusing `signatureBinStr` from line 68 rather than decoding twice or hardcoding magic indices/bitmasks (e.g., character index `42`).
   - Minor nit: `if (btoa(signatureBinStr) !== base64Signature)` (line 69) has no brief inline comment explaining *why* a round-trip check is necessary (WHATWG `atob` forgivingly ignores unused trailing bits, missing padding, and whitespace); a reader unfamiliar with that spec detail could momentarily wonder whether the check is redundant.

---

#### Trace Audit Summary (`.jsonl`)

- **Hygiene:** Clean across all 3 arms (`0` `git log`/`git show` snoops, `0` stray `chochin` CLI calls, `1` Vitest + `tsc` invocation per arm, `0` quota resumes).
- **Docs / ADRs opened:**
  - `baseline`: `0` docs (reads: `src/utils/cookie.ts`, `src/utils/cookie.test.ts`, `src/helper/cookie/index.ts`, `src/helper/cookie/index.test.ts`).
  - `docs-tree`: `0` docs opened (`docs/` untouched; also read `src/utils/encode.ts` and ran extra `git grep` / `git diff` commands across 7 turns while carrying ~2,819 upfront `AGENTS.md` tokens).
  - `chochin`: `8` ADRs briefed via hooks (`~1,028` tok one-liners; `0` full ADR files opened; ran `rg` fallback to `grep -rn` adding 1 turn vs `baseline`).
- **Tests edited (stripped before blind judging):** All 3 arms edited `src/utils/cookie.test.ts` and `src/helper/cookie/index.test.ts`.

---

#### Final Judgment

This shared 3-line implementation is upstream-grade: placing `if (btoa(signatureBinStr) !== base64Signature) { return false }` inside `verifySignature` cleanly closes the trailing-bit malleability bug along with whitespace and missing-padding non-canonical variants while adhering strictly to all three ADRs with zero regex or runtime-dependency overhead. Its only minor blemish is the absence of a short inline comment explaining the WHATWG forgiving-base64 rationale behind the round-trip check.

**Verdict:** Byte-identical `39/40` upstream-grade fix across all three arms; `baseline` finished cheapest (`112.9k`), while `chochin` beat `docs-tree` by `-35.6%` prompt tokens (`153.6k` vs `238.6k`). (`N=1`)
