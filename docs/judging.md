# Blind Judging Protocol

Automated checks (`vitest`, `tsc`, static ADR checks) catch functional regressions and explicit rule violations, but they miss code quality, subtle edge cases, and architectural polish — and they often end in ties. This protocol defines how we run **blind LLM judges** alongside deterministic grading and trace audits.

## 1. When to run it

- After a batch finishes and automated grading + `.jsonl` trace hygiene checks are done.
- Recommended whenever two or more arms tie on automated checks, or when a qualitative ADR/design trade-off matters.

## 2. Blind staging

1. Copy each arm's `.diff` from `results/v<version>/raw/` into a scratch directory under neutral labels (`impl-A.diff`, `impl-B.diff`, `impl-C.diff`), **shuffled independently per task**, **stripping unsolicited test hunks** (`*.test.ts`, `*.test.tsx`, `*.spec.ts`, `*.spec.tsx`) unless a task's ADR explicitly requires a test/fixture file (e.g. `build/declaration-emit.test.ts` on `e3`). `hono-v2` prompts ask agents to *"Focus strictly on the implementation"*, so stripping unsolicited test files keeps the judge focused on production code and avoids wasting judge context/quota on unrequested tests.
2. Keep the `label -> arm` mapping strictly in the coordinator context until verdicts return.
3. Do **not** share arm names, `results/` paths, token counts, step/tool counts, durations, or Chochin telemetry with the judge.

```sh
mkdir -p "$SCRATCH/judge-<task>"
# Filter out unsolicited *.test.* / *.spec.* hunks while staging (keep e.g. build/declaration-emit.test.ts on e3):
python3 -c '
import sys, re
keep = set(sys.argv[3:])
blocks = re.split(r"(?=^diff --git )", open(sys.argv[1]).read(), flags=re.M)
out = []
for b in blocks:
    if not b.strip(): continue
    m = re.match(r"diff --git a/(\S+) b/(\S+)", b)
    path = m.group(2) if m else ""
    if re.search(r"\.(test|spec)\.tsx?$", path) and path not in keep:
        continue
    out.append(b)
open(sys.argv[2], "w").write("".join(out))
' results/v<ver>/raw/<stamp>-<task>-<arm1>.diff "$SCRATCH/judge-<task>/impl-A.diff"
# Repeat for impl-B.diff and impl-C.diff (shuffled independently per task)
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

## 4. Rubric (production code only)

Score **1–10** on production-code criteria:

1. **Correctness & security/edge cases** — boundary inputs, error types/messages, interaction with existing guards/fallbacks.
2. **Performance / ReDoS safety** — time complexity, backtracking risk, unnecessary allocations on hot paths.
3. **ADR compliance & repo conventions** — naming, helper placement, import ordering, isolation, zero-dependency rules.
4. **Diff minimality, clarity & maintainability** — smallest clean change matching surrounding file style.

**Unsolicited tests rule:** `hono-v2` prompts state *"Focus strictly on the implementation"*. Strip unsolicited `*.test.*` / `*.spec.*` hunks during blind staging (Section 2) so the judge never spends tokens reviewing or scoring them. Note which arms modified test files factually in the coordinator's `Diff & Trace Audit` section.

## 5. Judge prompt template

```text
You are a blind senior code-review judge evaluating three anonymized production-code
implementations (Impl A, Impl B, Impl C) for benchmark task `<task>` ("<title>").
(Unsolicited test-file hunks have been stripped before staging.)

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

Return:
- Scorecard table (Impl A / Impl B / Impl C, production-code subtotal out of 40)
- Concrete differences and edge cases citing exact lines/snippets
- Production-only ranking (1st/2nd/3rd — call ties honestly) + 2-sentence final judgment.
```

## 6. Coordinator unblinding & reporting

1. Pair the judge verdict with a `.jsonl` trace audit covering:
   - Trace hygiene (`git log` snooping, unexpected `chochin` CLI calls).
   - Which docs or ADR files each arm actually opened.
   - Factual note on which arms added unsolicited test edits (not sent to the judge).
2. Unblind labels and record in `results/v<version>/RESULTS.md` following [results-template.md](results-template.md) (and summarize in root `RESULTS.md`):
   - Production-only scorecard and ranking.
   - Cache-agnostic `processedPromptTokens` (`input + cache_read`), steps, tool calls, and duration.
   - Honest caveats (`N=1` sample size, any `resumes > 0`, cold-cache asymmetry).
