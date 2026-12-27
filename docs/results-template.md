# Benchmark Results Template

Canonical three-level layout for benchmark documentation:

1. **Root dashboard ([`RESULTS.md`](../RESULTS.md)):** ~45–60 lines max. ONE rollup row per `(version, suite, model)` (never per-task walls), plus Arms legend and small-sample caveats.
2. **Per-version summary (`results/v<version>/RESULTS.md` or `RESULTS-<suite>.md`):** ~30–120 lines. Concise top `## Verdict` (3–5 bullets) + compact `## Overview` table grouped by tier (Mini / Regular / Large + Totals on `hono-v3`) where every task links directly to its single merged detail page. Exploratory probes live in `probes/` and get a short footer section.
3. **Merged per-task detail page (`results/v<version>/tasks/<task>.md`, or `tasks/<suite>-<task>.md` when a version holds multiple suites):** Combines the full `## Metrics` table, `## Diff & Trace Audit`, and full unblinded `## Blind Judge Verdict` (label mapping, hashes, scorecard, and verbatim critique) into ONE file per task so readers never jump across files.

## Rules

- **No invented data:** Leave unrecorded fields as `n/a` (metrics) or `*(not recorded)*` (blind judge verdict).
- **Cache-agnostic cost first:** Always lead token rows with `Prompt tokens (input + cache_read)` (`processedPromptTokens`).
- **Strip unit tests before judging & merge verdicts in place:** Following [judging.md](judging.md), stage diffs with `scripts/stage-judge.ts` (strips `*.test.*` / `*.spec.*` hunks while keeping ADR-required build fixtures like `build/declaration-emit.test.ts` on `e3`/`r3`/`l3`), persist the full unblinded verdict directly inside `results/v<version>/tasks/<task>.md` (or `probes/<probe>.md` for exploratory probes), and note agent-written test edits factually under `## Diff & Trace Audit`.
- **Uniform `N=1` and `N>1` layout:** Show the aggregate `## Metrics` table first; place per-run rows inside a collapsible `<details>` block only when `N > 1`.
- **Honest caveats:** Record `N`, `resumes > 0`, cold-cache/pause asymmetry, and telemetry quirks explicitly.

---

## Per-Version Summary Template (`results/v<version>/RESULTS-<suite>.md`)

```markdown
# Chochin Benchmark Results — `v<version>` (`<suite>`)

- **Chochin:** `v<version>` *(note plugin/package alignment or build flags)*
- **Suite:** `<suite>` (commit `<sha12>`, `<adr-count>` ADRs)
- **Arms:** `baseline` vs `<competitor>` vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--model <model>`, `--concurrency 6`, `--timeout 0`
- **Caveats:** <sample size, telemetry quirks, or "None beyond `N=1` directional sample size.">

## Verdict

- **Correctness / ADR compliance:** <which arm(s) passed reliably across tasks>
- **Code quality:** <cumulative blind-judge totals, or `*(not recorded)*`>
- **Cost & speed:** <`Prompt tokens (input + cache_read)` and step/duration trends vs `<competitor>` and `baseline`>
- **Bottom line:** <1–2 plain sentences balancing quality, cost, and caveats.>

## Overview (`<model>`, `<completed>/<total>` Sweep)

| Task | Tier / Cat | Func (`base` / `<comp>` / `chochin`) | Auto ADR (`base` / `<comp>` / `chochin`) | Prompt Tok (`base` / `<comp>` / `chochin`) | Judge Prod-Only (`base` / `<comp>` / `chochin`) | Key Finding |
|---|---|---|---|---|---|---|
| [`m1`](tasks/m1.md) | mini / security | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | **112k** / 195k / 158k | 38/40 / 38/40 / 38/40 | Byte-identical; `chochin` `-18.6%` vs `docs-tree` |
| **Mini (`m1`–`m3`)** | **3 mini** | 3/3 / 3/3 / 3/3 | 4/4 / 4/4 / 4/4 | **300k** / 392k / 532k | 117/120 / 117/120 / **118/120** | Tier rollup |
| **Total (`m1`–`l3`)** | **10/10 tasks** | 9/10 / 10/10 / **10/10** | 19/21 / 19/21 / **21/21** | **3.86M** / 4.64M / 4.40M | 326/380 / 325/380 / **354/380** | Sweep rollup |

## Exploratory Probes

<!-- Omit section if none -->
- **[Probe 1 — <Title>](probes/probe-1-<slug>.md)** (`<tasks>`): <1-sentence takeaway.>

---

See also: [vX.Y.Z RESULTS](../vX.Y.Z/RESULTS.md) · [Cross-version dashboard](../../RESULTS.md).
```

---

## Merged Per-Task Detail Template (`results/v<version>/tasks/<task>.md`)

```markdown
# `<task>` — <Short Title> (`#<pr>`)

← Back to [v<version> (`<suite>`) Summary](../RESULTS-<suite>.md)

*Driver/Model: `agy` / `<model>` · Batch: `<batch-id>` · `N=<n>` · `resumes=<r>` · Reports: [<stamp>-<suite>.md](../<stamp>-<suite>.md) · [JSON](../<stamp>-<suite>.json) · Raw: `../raw/<stamp>-<task>-*.{diff,jsonl}`*

## Metrics

| Metric | `baseline` | `<competitor>` | **`chochin`** | `chochin` vs `<competitor>` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** (`vitest`) | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | n/a | n/a | n/a | n/a | n/a |
| **Uncached `input_tokens`** | n/a | n/a | n/a | n/a | n/a |
| **`cache_read_tokens`** | n/a | n/a | n/a | n/a | n/a |
| **Total tokens** | n/a | n/a | n/a | n/a | n/a |
| **`output_tokens` (`thinking`)** | n/a | n/a | n/a | n/a | n/a |
| **Steps / Tools** | n/a | n/a | n/a | n/a | n/a |
| **Duration** *(wall / model if recorded)* | n/a | n/a | n/a | n/a | n/a |
| **Docs / ADRs opened** | none | `<n>` (`<files>`) | `<n>` (`<files>`; `<b>` briefed) | — | — |

<!-- Include ONLY when N > 1 -->
<details>
<summary>Per-run breakdown (N=<n>)</summary>

| Run | Batch | Arm | Func | Auto ADR | Prompt Tok | Total Tok | Steps / Tools | Dur | Notes |
|---:|---|---|---:|---:|---:|---:|---:|---:|---|
| 1 | `<batch>` | `baseline` | 1/1 | 2/2 | … | … | … | …s | … |

</details>

## Diff & Trace Audit

- **Code:** <shared/duplicated structure, edge cases, security/ADR compliance>
- **Tests (stripped before judging):** <which arms edited/ran tests, notable gaps; or "None added.">
- **Trace hygiene:** <`git log` snooping, `chochin` CLI calls, edit pauses, notable exploration>
- **Caveats:** <optional: cold cache, resumes, retry/stall notes, telemetry quirks>

## Blind Judge Verdict

<!-- If not recorded, replace below with: *(not recorded)* -->

- **Judge Model:** `<model>` (read-only blind subagent; unit-test hunks stripped)
- **Raw Prefix:** `../raw/<prefix>-*.{diff,jsonl}`

### Unblinding Mapping

| Blind Label | Arm | Prod Diff Lines | Prod SHA-256 (12) | Kept Prod Files | Stripped Test Files |
|---|---|---:|---|---|---|
| `impl-A` | … | … | `…` | … | … |

### Unblinded Scorecard (Production Only, /40)

| Criterion (1–10) | `baseline` | `<competitor>` | **`chochin`** |
|---|---:|---:|---:|
| 1. Correctness & security/edge cases | — | — | — |
| 2. Performance / ReDoS safety | — | — | — |
| 3. ADR compliance & repo conventions | — | — | — |
| 4. Diff minimality, clarity & maintainability | — | — | — |
| **Production-only subtotal** | **— / 40** | **— / 40** | **— / 40** |

**Ranking:** **1st:** … · **2nd:** … · **3rd:** … *(call ties honestly)*

### Verbatim Blind Judge Transcript

<Full judge scorecard, line-cited critique, and final judgment.>

**Verdict:** <1 line combining correctness, production quality, prompt-token cost, and `N` caveat.>
```

## Metric Formatting Conventions

- Overview tables abbreviate token counts (`152k`, `2.48M`); per-task `Metrics` tables use exact comma-formatted integers (`151,808`, `2,480,215`).
- For `N > 1`, `Functional` and `Automated ADR` show cumulative `passed/total (%)`, and token/step/tool/duration cells show per-run averages (`avg`).
- Delta columns (`chochin` vs `<competitor>` and `chochin` vs `baseline`) report percentage deltas for tokens/duration and signed diffs for steps/tools.
- If a blind judge omits a criterion (e.g., `Performance / ReDoS` on pure type-declaration tasks `e3`, `r3`, `l3`), mark that cell `—` and show the actual denominator (`/ 30`).
