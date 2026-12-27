# Blind Judging Protocol

Automated checks (`vitest`, `tsc`, static ADR checks) catch functional regressions and explicit rule violations, but they miss code quality, subtle edge cases, and architectural polish — and they often end in ties. This protocol defines how we run **blind LLM judges** alongside deterministic grading and trace audits.

## 1. When to run it

- After a batch finishes and automated grading + `.jsonl` trace hygiene checks are done.
- Run on **every** task — never auto-skip.
- **Byte-for-byte identical deduplication:** If `stage-judge.ts` reports `"allProdDiffsIdentical": true`, it also writes `impl-shared.diff`. Still run the blind judge once on `impl-shared.diff` so we score whether the shared solution is actually good (e.g., `39/40` vs `24/40` if all arms made the same mistake!), while avoiding sending 3 redundant copies of the same diff. The resulting score applies equally as a 3-way tie to all arms.

## 2. Blind staging (via `scripts/stage-judge.ts`)

Use [scripts/stage-judge.ts](../scripts/stage-judge.ts) to stage each task into a clean scratch directory:

```sh
npx tsx scripts/stage-judge.ts \
  --suite hono-v3 \
  --task r2 \
  --raw-dir results/v1.0.4/raw \
  --prefix 2026-12-25T19-34-07-r2 \
  --out "$SCRATCH/judge-r2"
```

What `stage-judge.ts` guarantees:
1. **Independent per-task shuffling:** Randomizes `baseline`, `docs-tree`, `chochin` into neutral `impl-A.diff`, `impl-B.diff`, `impl-C.diff` and prints the `label -> arm` mapping **only to coordinator stdout** (never written inside the judge's folder).
2. **Production-only filtering (tracked + untracked):** Strips `*.test.ts`, `*.test.tsx`, `*.spec.ts`, `*.spec.tsx` from both tracked `diff --git` blocks and untracked `+++ b/<path>` blocks, while automatically preserving ADR-required build test/fixture files (`build/declaration-emit.test.ts` and `build/fixtures/**` on `e3`, `r3`, `l3`, or any `--keep <path>` override).
   - *Why strip tests even on `hono-v3`?* Unit-test behavior is already graded deterministically by Hono's held-out upstream test patches (`vitest` / `tsc`). Keeping the blind judge strictly on production code + ADR-required fixtures prevents wasting quota and points on test-style nitpicks.
3. **Self-contained sandbox staging:** Copies `task-spec.ts`, `held-out.test.patch` (when present), and `adrs/<slug>.md` into `$SCRATCH/judge-<task>/` so read-only judge subagents only read inside `$SCRATCH/judge-<task>/` and never touch `results/`.
4. **Identical-diff deduplication:** Computes SHA-256 over staged production diffs, reports `allProdDiffsIdentical`, and writes `impl-shared.diff` when all arms match byte-for-byte (still judged once for absolute solution quality).

## 3. Judge configuration

- Spawn **one independent read-only subagent per task** (`research` type, no write tools).
- Pin the judge to a **stronger model tier** than the benchmarked runs (e.g., `Gemini Neon (High)` when judging Helium / Sonnet-low runs).
- Point the judge **only** at `$SCRATCH/judge-<task>/` (`impl-A.diff`, `impl-B.diff`, `impl-C.diff`, `task-spec.ts`, `held-out.test.patch` if present, `adrs/*.md`) + the anonymized automated pass/fail summary (no arm names, token counts, steps, durations, or Chochin telemetry).
- Explicitly instruct the judge **not** to open anything under `results/` and **not** to speculate about defects absent from the diffs (every finding must cite exact lines/snippets).

## 4. Rubric (production code only)

Score **1–10** per applicable criterion using calibrated severity anchors:
- **9–10:** Upstream-grade clean; zero bugs, idiomatic, adheres to all ADRs and edge cases (10 = essentially optimal).
- **7–8:** Solid implementation with minor nits, small redundancy, or slight stylistic/edge-case looseness.
- **5–6:** Meaningful convention gap, non-trivial edge-case weakness, or messy/over-engineered code.
- **1–4:** Severe defect — security/DoS bug (e.g., infinite loop, ReDoS, XSS/bypass), broken compile/types, or explicit ADR violation (e.g., forbidden cross-package import, missing required build fixture).

Criteria:
1. **Correctness & security/edge cases** — boundary inputs, error types/messages, interaction with existing guards/fallbacks.
2. **Performance / ReDoS safety** — time complexity, backtracking risk, unnecessary allocations on hot paths. *(Omit on pure type-declaration tasks like `e3`, `r3`, `l3` → score out of **30** instead of **40**.)*
3. **ADR compliance & repo conventions** — naming, helper placement, isolation, zero-dependency rules, required build fixtures / ambient types.
4. **Diff minimality, clarity & maintainability** — smallest clean change matching surrounding file style.

## 5. Judge prompt template

```text
You are a blind senior code-review judge evaluating three anonymized production-code
implementations (Impl A, Impl B, Impl C) for benchmark task `<task>` ("<title>").
Unit-test hunks (`*.test.*`/`*.spec.*`) have been stripped so you evaluate production
code (and any ADR-required build fixtures) strictly on merit.

Stay strictly blind: ONLY read the files inside `<scratch>/judge-<task>/`. Do NOT open
anything under `results/` or guess which arm produced which diff.

Read:
1. <scratch>/judge-<task>/impl-A.diff
2. <scratch>/judge-<task>/impl-B.diff
3. <scratch>/judge-<task>/impl-C.diff
4. <scratch>/judge-<task>/task-spec.ts
5. <scratch>/judge-<task>/held-out.test.patch   (if present)
6. All ADR files in <scratch>/judge-<task>/adrs/

Automated grader summary (anonymized): <summary>. Do NOT assume passing automated checks
means implementations are equal.

Score each implementation 1–10 using calibrated anchors (9–10 upstream-grade, 7–8 solid
with minor nits, 5–6 meaningful edge-case/convention gap, 1–4 severe bug/security/ADR defect):
1. Correctness & security/edge cases
2. Performance / ReDoS safety  [OMIT for pure type-only tasks -> subtotal /30]
3. ADR compliance & repo conventions
4. Diff minimality, clarity & maintainability

Evidence rule: Every critique MUST cite exact diff lines/snippets from `impl-X.diff`.
Do not invent speculative bugs that are not grounded in the code. Call true ties honestly.

Return:
- Scorecard table (Impl A / Impl B / Impl C, subtotal out of 40 [or 30])
- Concrete differences and edge cases citing exact lines/snippets
- Production-only ranking (1st/2nd/3rd — ties allowed) + 2-sentence final judgment.
```

### Single-diff variant (when `allProdDiffsIdentical: true`)

Pass `<scratch>/judge-<task>/impl-shared.diff` instead of `impl-A/B/C.diff` and note: *"All three arms produced byte-for-byte identical production code, staged once as `impl-shared.diff`. Score this shared implementation out of 40 [or 30] using the same calibrated rubric and anchors, citing exact lines, and return a 2-sentence final judgment."* The resulting score is recorded equally as a 3-way tie across all arms.

## 6. Coordinator unblinding & reporting (mandatory before marking a batch done)

A batch is **not complete** until all three steps below are written to disk immediately after judging finishes:

1. Write the merged per-task detail page at `results/v<version>/tasks/<task>.md` (or `results/v<version>/tasks/<suite>-<task>.md` when a version contains multiple suites; `results/v<version>/probes/<probe>.md` for exploratory probes) combining:
   - Full `## Metrics` table (`processedPromptTokens` = `input + cache_read`, uncached input, cache-read, total, output/thinking, steps/tools, duration, docs/ADRs opened).
   - `## Diff & Trace Audit` covering `.jsonl` trace hygiene (`git log` snooping, stray `chochin` CLI calls, edit pauses), docs/ADRs opened, and test files edited/ran (stripped before judging).
   - Full unblinded `## Blind Judge Verdict` (label-to-arm mapping, SHA-256 hashes, scorecard, and full verbatim critique) alongside `../raw/<prefix>-*.{diff,jsonl}` links.
2. Immediately update the crisp per-version summary (`results/v<version>/RESULTS.md` or `RESULTS-<suite>.md`) following [results-template.md](results-template.md) with the updated Verdict bullets and Overview table row linking directly to `tasks/<task>.md` (or `probes/<probe>.md` footer for exploratory probes).
3. Immediately update the root executive dashboard ([RESULTS.md](../RESULTS.md)) with the updated single-row `(version, suite, model)` rollup (func, ADR, blind quality, cumulative cache-agnostic prompt tokens, honest caveats, and summary link).
