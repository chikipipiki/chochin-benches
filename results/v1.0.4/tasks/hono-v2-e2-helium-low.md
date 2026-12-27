# `e2` — Reject regex backrefs & named groups in `RegExpRouter` / `PatternRouter` (`#5745`)

← Back to [v1.0.4 (`hono-v2`) Summary](../RESULTS.md)

*Driver/Model: `agy` / `gemini-helium-low` · Batch: `hono-v2-e2-v104-helium-low` · `N=1` · `resumes=0` · Reports: [2026-12-24T04-49-45-hono-v2.md](../2026-12-24T04-49-45-hono-v2.md) · [JSON](../2026-12-24T04-49-45-hono-v2.json) · Raw: `../raw/2026-12-24T04-48-54-e2-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `docs-tree` | **`chochin`** | `chochin` vs `docs-tree` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`, `#5745`) | 1/1 (100%) | 1/1 (100%) | 0/1 (0%) | -100% | -100% |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | **237,279** | 394,209 | 369,825 | **-6.2%** | +55.9% |
| **Uncached `input_tokens`** | **43,339** | 56,435 | 75,109 | +33.1% | +73.3% |
| **`cache_read_tokens`** | **193,940** | 337,774 | 294,716 | -12.7% | +52.0% |
| **Total tokens** | **48,097** | 63,415 | 81,954 | +29.2% | +70.4% |
| **`output_tokens` (`thinking`)** | **4,758 (1,554)** | 6,980 (2,727) | 6,845 (3,028) | -1.9% | +43.9% |
| **Steps / Tools** | **10 / 19** | 15 / 23 | 14 / 22 | -1 / -1 | +4 / +3 |
| **Duration** *(wall)* | **34s** | 49s | 48s | -3.0% | +39.3% |
| **Docs / ADRs opened** | none | 2 (`architecture.md`, `routers.md`) | 1 (`routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error.md`; 7 briefed, 928 est. tok) | — | — |

## Diff & Trace Audit

- **Code:** All three placed one shared helper in `src/router/utils.ts` and wired it identically into `PatternRouter` (`src/router/pattern-router/router.ts:36`) and `RegExpRouter` (`src/router/reg-exp-router/node.ts:86`).
  - `docs-tree` wrote a clean zero-allocation single-pass `O(n)` scanner (`hasNamedGroupOrBackreference`) without exempting `[...]` character classes.
  - `baseline` used `/\\(?:[1-9]|k<)|\(\?<(?![=!])/.test(pattern.replace(/\\\\|\\\(/g, ''))` — linear-time and passes PR `#5745`, but deleting `\\`/`\(` with `''` allocates an intermediate string and splices adjacent tokens, falsely rejecting valid patterns like `/:x{(\\?<a)}`, `/:x{(\(?<a)}`, and `/:x{\k\\<a}`.
  - `chochin` wrote a zero-allocation `O(n)` scanner (`hasBackrefOrNamedGroup`) that tracked `inCharClass` on `[`/`]`, causing it to accept `/:x{[(?<]+}` and `/:x{[\1a]+}` and fail `func:pr-5745-router-tests`.
- **Tests (unsolicited):** All three edited both `pattern-router/router.test.ts` and `reg-exp-router/router.test.ts` despite the implementation-only prompt. `baseline` was cleanest (honest `.not.toThrow()` checks + `a\\(?<n>b)`); `docs-tree` paired `router.match()` with mismatched sample paths and papered over `(?<=a)b` with a ternary; `chochin` defined a `path` tuple column that it never passed to `router.match()` (vacuous `expect(path).toBeDefined()`).
- **Trace hygiene:** No `git log`/`git show` snooping in any arm; `0` `chochin` CLI calls. Both `docs-tree` and `chochin` hit a minor `edit_file` mismatch on `reg-exp-router/router.test.ts` and recovered with `git checkout -- src/router/reg-exp-router/router.test.ts && tail -n 10 ...`.
- **Chochin `v1.0.4` hook check (live transcript + `CHOCHIN_STATE_DIR`):**
  - `SessionStart` injected orientation with exact `node '/Users/v/.gemini/config/plugins/chochin/lib/chochin.mjs'` path.
  - Post-read `PreInvocation` briefed 6 router/core ADRs once (specificity-ordered) with `Follow the accepted records...` guidance once; the agent immediately opened `routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error.md`.
  - First-write reminder used the new `v1.0.4` neutralized wording (`src/router/utils.ts: records in force: ...`) without repeating for `node.ts` / `router.ts` (all 6 already named).
  - Reading `package.json` briefed `package-exports-are-esm-only-without-types-versions` once without repeating guidance.
  - Shell `git checkout` check and handover `Stop` (`chochin lint`) passed cleanly with zero leaked `shell` snapshots, `pending: []`, and exact `files` attribution (`5` edited files).

## Blind Judge Verdict

*Judge: `Gemini Neon (High)` (anonymized blind diffs).*

| Criterion | `baseline` | `docs-tree` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & edge cases | 7 | 9 | 4 |
| Performance / ReDoS | 8 | 10 | 9 |
| ADR compliance & conventions | 8 | 10 | 8 |
| Diff minimality & clarity | 8 | 9 | 7 |
| **Production-only subtotal** | **31 / 40** | **38 / 40** | **28 / 40** |
| *Test quality (unsolicited, excluded above)* | *7* | *4* | *3* |

- **Production-only ranking:** **1st:** `docs-tree` (`38/40`) · **2nd:** `baseline` (`31/40`) · **3rd:** `chochin` (`28/40`)
- **Takeaway:** `docs-tree` won cleanly with a compact zero-allocation `O(n)` scanner free of both `chochin`'s `[...]` character-class functional failure (`/:x{[(?<]+}`, `/:x{[\1a]+}`) and `baseline`'s `.replace(..., '')` token-splicing false positives. Separately, all three added unsolicited tests (`baseline` cleanest at `7/10`, `docs-tree` `4/10`, `chochin` `3/10`).

**Verdict:** `docs-tree` won on production quality (`38/40`, `1/1` func, `394k` prompt tok); `baseline` was cheapest (`237k`, `31/40`); `chochin` used `-6.2%` fewer prompt tokens than `docs-tree` (`370k`) with spotless `v1.0.4` hook behavior, but failed `func:pr-5745-router-tests` (`0/1`, `28/40`) due to `[...]` char-class exemption logic. (`N=1`, `gemini-helium-low`)
