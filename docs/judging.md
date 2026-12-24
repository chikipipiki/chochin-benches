# Blind Judging Protocol

Automated checks (`vitest`, `tsc`, static ADR checks) catch functional regressions and explicit rule violations, but they miss code quality, subtle edge cases, and architectural polish — and they often end in ties. This protocol defines how we run **blind LLM judges** alongside deterministic grading and trace audits.

## 1. When to run it

- After a batch finishes and automated grading + `.jsonl` trace hygiene checks are done.
- Recommended whenever two or more arms tie on automated checks, or when a qualitative ADR/design trade-off matters.

## 2. Blind staging

1. Copy each arm's `.diff` from `results/v<version>/raw/` into a scratch directory under neutral labels (`impl-A.diff`, `impl-B.diff`, `impl-C.diff`), **shuffled independently per task**.
2. Keep the `label -> arm` mapping strictly in the coordinator context until verdicts return.
3. Do **not** share arm names, `results/` paths, token counts, step/tool counts, durations, or Chochin telemetry with the judge.

```sh
mkdir -p "$SCRATCH/judge-<task>"
cp results/v<ver>/raw/<stamp>-<task>-<arm1>.diff "$SCRATCH/judge-<task>/impl-A.diff"
cp results/v<ver>/raw/<stamp>-<task>-<arm2>.diff "$SCRATCH/judge-<task>/impl-B.diff"
cp results/v<ver>/raw/<stamp>-<task>-<arm3>.diff "$SCRATCH/judge-<task>/impl-C.diff"
```

## 3. Judge configuration

- Spawn **one independent read-only subagent per task** (`research` type, no write tools).
- Pin the judge to a **stronger model tier** than the benchmarked runs (e.g., `Gemini Neon (High)` when judging Helium / Sonnet-low runs).
- Give the judge access only to:
  1. The staged blind diffs (`impl-A.diff`, `impl-B.diff`, `impl-C.diff`).
  2. The task definition (`suites/<suite>/tasks/<task>.ts`).
  3. The held-out test patch (`suites/<suite>/patches/<task>.test.patch`), if any.
  4. The task's relevant ADR files (`suites/<suite>/overlay/docs/chochin/adr/*.md`).
  5. The automated pass/fail summary (without arm names or metrics).
- Explicitly instruct the judge **not** to read anything under `results/`.

## 4. Rubric (production code separate from unsolicited tests)

Score **1–10** on production-code criteria:

1. **Correctness & security/edge cases** — boundary inputs, error types/messages, interaction with existing guards/fallbacks.
2. **Performance / ReDoS safety** — time complexity, backtracking risk, unnecessary allocations on hot paths.
3. **ADR compliance & repo conventions** — naming, helper placement, import ordering, isolation, zero-dependency rules.
4. **Diff minimality, clarity & maintainability** — smallest clean change matching surrounding file style.

**Unsolicited tests rule:** `hono-v2` prompts state *"Focus strictly on the implementation"*. When an arm adds tests anyway:
- Score **Test quality (unsolicited)** in a **separate row**, outside the production-code subtotal.
- Never let unsolicited test scores decide the production-code ranking (note any bugs or false confidence in added tests separately).

## 5. Judge prompt template

```text
You are a blind senior code-review judge evaluating three anonymized implementations
(Impl A, Impl B, Impl C) for benchmark task `<task>` ("<title>").

Stay strictly blind: do NOT open anything under `results/`. Only read the files below.

Read:
1. <scratch>/judge-<task>/impl-A.diff
2. <scratch>/judge-<task>/impl-B.diff
3. <scratch>/judge-<task>/impl-C.diff
4. suites/<suite>/tasks/<task-file>.ts
5. suites/<suite>/patches/<patch-file>.test.patch   (if present)
6. Relevant ADRs in suites/<suite>/overlay/docs/chochin/adr/

Automated checks: <summary, no arm names or metrics>. Do NOT assume they are equal.

Score each implementation 1–10 on:
1. Correctness & security/edge cases
2. Performance / ReDoS safety
3. ADR compliance & repo conventions
4. Diff minimality, clarity & maintainability
5. Unsolicited test quality — score SEPARATELY; prompts do not ask for tests
   ("Focus strictly on the implementation"), so exclude this row from the
   production-code subtotal and ranking.

Return:
- Scorecard table (Impl A / Impl B / Impl C, production-only subtotal out of 40,
  plus separate unsolicited test row)
- Concrete differences and edge cases citing exact lines/snippets
- Production-only ranking (1st/2nd/3rd — call ties honestly) + 2-sentence final judgment.
```

## 6. Coordinator unblinding & reporting

1. Pair the judge verdict with a `.jsonl` trace audit covering:
   - Trace hygiene (`git log` snooping, unexpected `chochin` CLI calls).
   - Which docs or ADR files each arm actually opened.
2. Unblind labels and record in `results/v<version>/RESULTS.md` following [results-template.md](results-template.md) (and summarize in root `RESULTS.md`):
   - Production-only scorecard and ranking (separately from unsolicited test quality).
   - Cache-agnostic `processedPromptTokens` (`input + cache_read`), steps, tool calls, and duration.
   - Honest caveats (`N=1` sample size, any `resumes > 0`, cold-cache asymmetry).
