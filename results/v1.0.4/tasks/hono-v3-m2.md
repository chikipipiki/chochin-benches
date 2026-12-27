# `m2` — Strip `Expect` and `Connection` headers from proxied requests (`#5767`)

← Back to [v1.0.4 (`hono-v3`) Summary](../RESULTS-hono-v3.md)

*Driver/Model: `agy` / `gemini-helium-medium` · Batch: `hono-v3-56adr-m2-m3` · `N=1` · `resumes=0` · Reports: [2026-12-25T21-48-40-hono-v3.md](../2026-12-25T21-48-40-hono-v3.md) · [JSON](../2026-12-25T21-48-40-hono-v3.json) · Raw: `../raw/2026-12-25T21-48-10-m2-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5767`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **76,241** | 105,957 | 129,115 | +21.9% | +69.4% |
| **Uncached `input_tokens`** | **24,494** | 33,759 | 31,915 | **-5.5%** | +30.3% |
| **`cache_read_tokens`** | **51,747** | 72,198 | 97,200 | +34.6% | +87.8% |
| **Total tokens** | **28,147** | 37,969 | 35,862 | **-5.5%** | +27.4% |
| **`output_tokens` (`thinking`)** | **3,653 (1,590)** | 4,210 (2,254) | 3,947 (2,299) | **-6.2%** | +8.0% |
| **Steps / Tools** | **4 / 5** | 4 / 6 | 6 / 7 | +2 / +1 | +2 / +2 |
| **Duration** *(wall)* | **21s** | 21s | 25s | +16.9% | +18.0% |
| **Docs / ADRs opened** | none | 1 (`docs/subsystems/helpers.md`) | 1 (`proxy-and-cookie-helpers-strip-hop-headers-and-enforce-prefixes`; 4 briefed, 557 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three arms produced the exact same `+2/-0` production diff (`req.headers.delete('expect')` + `req.headers.delete('connection')`) in `src/helper/proxy/index.ts` (SHA-256 `5dd77db4450a`).
- **Tests (agent-written, discarded for grading & stripped before judging):** All three updated `src/helper/proxy/index.test.ts`.
- **Trace hygiene:** Clean (`git_snoop=0`, `chochin_cli=0`).

## Blind Judge Verdict

- **Task:** `m2` — Strip `Expect` and `Connection` headers from proxied requests (`#5767`)
- **Suite snapshot:** Upgraded `hono-v3` (56 ADRs / 8,172-line 20-file `docs-tree` with cross-links)
- **Batch:** `hono-v3-56adr-m2-m3` (`agy` / `gemini-helium-medium`, `chochin@1.0.4`)
- **Judge Model:** `Gemini Neon (High)` (blind read-only subagent, `1725e321-b839-4819-85ea-2a34002a0389`)
- **Mode:** Single-diff deduplicated (`allProdDiffsIdentical: true`, SHA-256 `5dd77db4450a`, 14 lines in `src/helper/proxy/index.ts`)
- **Unblinded Mapping:** `impl-A` = `chochin`, `impl-B` = `baseline`, `impl-C` = `docs-tree` (byte-identical production diffs; unit-test hunks stripped)
- **Raw diffs:** `../raw/2026-12-25T21-48-10-m2-{baseline,docs-tree,chochin}.diff`

---

#### Scorecard — Task `m2` (Shared Implementation)

| Criterion | Shared Impl | Notes |
| --- | :---: | --- |
| 1. Correctness & security/edge cases | **9 / 10** | Fixes both raw-request and `headers`-override paths cleanly; minor RFC 9110 nuance on `Connection`-nominated headers in `headers` overrides |
| 2. Performance / ReDoS safety | **10 / 10** | Two O(1) Web Standard `Headers.prototype.delete()` calls with literal strings; zero regexes or allocations |
| 3. ADR compliance & repo conventions | **9 / 10** | Fully Web Standard / zero-dep and matches local style; other ADR hop-by-hop headers remain outside this final `req.headers` cleanup block |
| 4. Diff minimality, clarity & maintainability | **10 / 10** | Minimal `+2 / -0` diff placed directly alongside existing final-request header deletions |
| **Subtotal** | **38 / 40** | **Upstream-grade (3-way tie: `baseline` = `docs-tree` = `chochin` = 38/40)** |

---

#### Concrete Analysis & Edge Cases

Evaluated diff (`src/helper/proxy/index.ts`, lines 173–179):

```ts
  req.headers.delete('transfer-encoding')
  req.headers.delete('keep-alive')
  req.headers.delete('accept-encoding')
+ req.headers.delete('expect')
+ req.headers.delete('connection')

  const res = await (customFetch || fetch)(req)
```

1. **Correctness & security/edge cases (9/10):**
   - Placing `req.headers.delete('expect')` and `req.headers.delete('connection')` at lines 176–177 on the finalized `Request` immediately before `await (customFetch || fetch)(req)` guarantees both headers are stripped regardless of whether they came from the raw incoming request (`proxy(targetUrl, c.req)`) or from caller-supplied `headers` overrides (`headers: { ...c.req.header(), 'X-Forwarded-Host': 'example.com' }`).
   - Web Standard `Headers.prototype.delete()` handles header names case-insensitively (`Expect`, `EXPECT`, `Connection`, etc.), is a safe no-op when absent, and leaves non-hop-by-hop headers (`Custom-Header`, `X-Forwarded-Host`) untouched.
   - **Minor RFC 9110 §7.6.1 edge case (grounded in line 177):** Calling `req.headers.delete('connection')` unconditionally removes the `Connection` header itself without first inspecting `req.headers.get('connection')` to strip headers nominated by it on `req.headers`. In the override pattern `headers: { ...c.req.header(), ... }`, if an incoming request carried both `Connection: keep-alive, x-foo` and an `x-foo` header, `connection` is stripped at line 177 while `x-foo` would remain on the outgoing `req.headers`. (Outside the explicit task prompt and held-out test assertions, so a minor nit rather than a blocker.)

2. **Performance / ReDoS safety (10/10):**
   - Both added lines (`req.headers.delete('expect')` and `req.headers.delete('connection')`) use static string literals with no regexes, parsing, string splitting, or heap allocations. Zero ReDoS surface and negligible runtime cost on the hot proxy path.

3. **ADR compliance & repo conventions (9/10):**
   - **`zero-runtime-dependencies-web-standards`:** Fully compliant — relies exclusively on the Web Standard `Headers` API (`req.headers.delete(...)`), introduces no `node:*` imports, no `process.env` reads, and no runtime dependencies.
   - **`proxy-and-cookie-helpers-strip-hop-headers-and-enforce-prefixes`:** Directly enforces stripping `connection` (explicitly required by the ADR) plus `expect`, reusing the existing cleanup block in `src/helper/proxy/index.ts`. Style matches lines 173–175 exactly (2-space indentation, single quotes, no semicolons, lowercase header names).
   - **Minor ADR scope note (grounded in lines 173–177):** The final `req.headers.delete(...)` cleanup block before `fetch` covers `transfer-encoding`, `keep-alive`, `accept-encoding`, `expect`, and `connection`, but does not guard the other ADR-listed hop-by-hop headers (`proxy-authenticate`, `proxy-authorization`, `te`, `trailer`, `upgrade`) if a caller re-injects them via `proxyInit.headers` overrides.

4. **Diff minimality, clarity & maintainability (10/10):**
   - Strictly scoped `+2 / -0` change in `src/helper/proxy/index.ts` right next to the three existing `req.headers.delete(...)` calls, with zero extraneous churn, dead code, or premature abstraction.

---

#### Trace Audit Summary (`.jsonl`)

- **Hygiene:** Clean across all 3 arms (`0` `git_snoop`, `0` stray `chochin` CLI calls, `1` Vitest + `tsc` run each, `0` resumes).
- **Docs / ADRs opened:**
  - `baseline`: `0` docs (`4` steps, `76,241` prompt tok).
  - `docs-tree`: `1` doc opened (`docs/subsystems/helpers.md`, `4` steps, `105,957` prompt tok).
  - `chochin`: `4` ADRs briefed (`~557` tok) and opened `docs/chochin/adr/proxy-and-cookie-helpers-strip-hop-headers-and-enforce-prefixes.md` (`6` steps, `129,115` prompt tok; ran an extra `git diff` turn).
- **Tests edited (stripped before blind judging):** All 3 arms edited `src/helper/proxy/index.test.ts`.

---

#### Final Judgment

This shared implementation is an upstream-grade, minimal, and idiomatic fix that cleanly resolves both raw-request and `headers`-override propagation of `Expect` and `Connection` while adhering strictly to Hono's Web Standards and zero-dependency ADRs. Its only notable edge case is that deleting `'connection'` at line 177 does not strip `Connection`-nominated custom headers if re-introduced via caller-supplied `headers` overrides, which is a minor RFC 9110 refinement outside the scoped PR requirements.

**Verdict:** Byte-identical `38/40` upstream-grade fix across all three arms; `baseline` (`76.2k`) and `docs-tree` (`106.0k`, `4` steps) ran cheaper than `chochin` (`129.1k`, `6` steps), though `chochin` had slightly lower uncached input (`31.9k` vs `docs-tree` `33.8k`). (`N=1`)
