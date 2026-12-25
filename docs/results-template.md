# Benchmark Results Template (`results/v<version>/RESULTS.md`)

Canonical layout for every per-version rollup under `results/v<version>/RESULTS.md`. Keep headings, column order, and metric labels identical across versions so runs are easy to scan and compare.

## Rules

- **No invented data:** Leave unrecorded fields as `n/a` (metrics) or `*(not recorded)*` (blind judge verdict).
- **Cache-agnostic cost first:** Always lead token rows with `Prompt tokens (input + cache_read)` (`processedPromptTokens`).
- **Strip unit tests before judging & persist verdicts:** Following [judging.md](judging.md), stage diffs with `scripts/stage-judge.ts` (strips `*.test.*` / `*.spec.*` hunks while keeping ADR-required build fixtures like `build/declaration-emit.test.ts` on `e3`/`r3`/`l3`), persist the full unblinded verdict to `results/v<version>/judges/<prefix>.md`, and note agent-written test edits factually under `Diff & Trace Audit`.
- **Uniform `N=1` and `N>1` layout:** Always show the aggregate Metrics table first. Put individual run rows and notes inside a collapsible `<details>` block only when `N > 1`.
- **Honest caveats:** Record `N`, `resumes > 0`, cold-cache/pause asymmetry, and telemetry quirks explicitly.

---

## Copy-Paste Template

```markdown
# Chochin Benchmark Results — `v<version>` (`<suite>`)

- **Chochin:** `v<version>` *(note plugin/package alignment if unusual)*
- **Suite:** `<suite>` (commit `<sha12>`, `<adr-count>` ADRs)
- **Arms:** `baseline` vs `<competitor>` vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--concurrency 3`, `--timeout 0`
- **Caveats:** <sample size, telemetry quirks, or "None beyond `N=1` directional sample size.">

## Summary

- **`<task>` (`N=<n>`):** <condensed version of the task's `**Verdict:**` one-liner>

## Overview

| Task | Model | N/arm | Functional (`base` / `<comp>` / `chochin`) | Auto ADR (`base` / `<comp>` / `chochin`) | Prompt Tok (`base` / `<comp>` / `chochin`) | Judge Prod-Only (`base` / `<comp>` / `chochin`) | Caveats |
|---|---|---:|---|---|---|---|---|
| `<id>` | `<model>` | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 152k / 508k / **317k** | 30/40 / **36/40** / **36/40** | `N=1` |

## Verdict

- **Correctness / ADR compliance:** <which arm(s) passed reliably across tasks>
- **Code quality:** <from blind judge / manual audit, or `*(not recorded)*`>
- **Cost & speed:** <`Prompt tokens (input + cache_read)` and step/duration trends vs `<competitor>` and `baseline`>
- **Confidence:** <`Low (N=1)` / `Directional (N=3–4)` / `Mixed (resumed runs)`>
- **Bottom line:** <1–2 plain sentences balancing quality, cost, and caveats.>

---

### `<task>` — <Short Title> (`#<pr>`)

*Driver/Model: `agy` / `<model>` · Batch: `<batch-id>` · `N=<n>` · `resumes=<r>` · Reports: [<stamp>-<suite>.md](<stamp>-<suite>.md) · [JSON](<stamp>-<suite>.json) · Raw: `raw/<stamp>-<task>-*.{diff,jsonl}`*

#### Metrics

| Metric | `baseline` | `<competitor>` | **`chochin`** | `chochin` vs `<competitor>` | `chochin` vs `baseline` |
|---|---:|---:|---:|---:|---:|
| **Status** | `ok` | `ok` | `ok` | — | — |
| **Functional** | 1/1 (100%) | 1/1 (100%) | 1/1 (100%) | tied | tied |
| **Automated ADR** | 2/2 (100%) | 2/2 (100%) | 2/2 (100%) | tied | tied |
| **Prompt tokens (`input + cache_read`)** | n/a | n/a | n/a | n/a | n/a |
| **Uncached `input_tokens`** | n/a | n/a | n/a | n/a | n/a |
| **`cache_read_tokens`** | n/a | n/a | n/a | n/a | n/a |
| **Total tokens** | n/a | n/a | n/a | n/a | n/a |
| **`output_tokens` (`thinking`)** | n/a | n/a | n/a | n/a | n/a |
| **Steps / Tools** | n/a | n/a | n/a | n/a | n/a |
| **Duration** *(wall / model if recorded)* | n/a | n/a | n/a | n/a | n/a |
| **Docs / ADRs opened** | none | `<n>` (`<files>`) | `<n>` (`<files>`; `<b>` briefed) | — | — |

#### Diff & Trace Audit

- **Code:** <shared/duplicated structure, edge cases, security/ADR compliance>
- **Tests (unsolicited):** <which arms added tests, notable gaps or false-confidence checks; or "None added.">
- **Trace hygiene:** <`git log` snooping, `chochin` CLI calls, notable exploration behavior>
- **Caveats:** <optional: cold cache, resumes, retry/stall notes, telemetry quirks>

#### Blind Judge Verdict

<!-- If not recorded, replace the block below with: *(not recorded)* -->

*Judge: `<model>` (anonymized production-only diffs; unsolicited test hunks stripped).*

| Criterion | `baseline` | `<competitor>` | **`chochin`** |
|---|---:|---:|---:|
| Correctness & edge cases | — | — | — |
| Performance / ReDoS | — | — | — |
| ADR compliance & conventions | — | — | — |
| Diff minimality & clarity | — | — | — |
| **Production-only subtotal** | **— / 40** | **— / 40** | **— / 40** |

- **Production-only ranking:** **1st:** … · **2nd:** … · **3rd:** … *(call ties honestly)*
- **Takeaway:** <1–2 sentences summarizing production-code differences.>

**Verdict:** <1 line combining correctness, production quality, prompt-token cost, and `N` caveat.>

<!-- Include ONLY when N > 1 -->
<details>
<summary>Per-run breakdown (N=<n>)</summary>

| Run | Batch | Arm | Func | Auto ADR | Prompt Tok | Total Tok | Steps / Tools | Dur | Notes |
|---:|---|---|---:|---:|---:|---:|---:|---:|---|
| 1 | `<batch>` | `baseline` | 1/1 | 2/2 | … | … | … | …s | … |

</details>

---

## Pending Tasks

- `<task>` — <Short Title> (`#<pr>`) *(omit section if none)*

See also: [vX.Y.Z RESULTS.md](../vX.Y.Z/RESULTS.md) · [Cross-version index](../../RESULTS.md).
```

## Metric Formatting Conventions

- Overview table abbreviates token counts (`152k`, `2.48M`); per-task `Metrics` tables use exact comma-formatted integers (`151,808`, `2,480,215`).
- For `N > 1`, `Functional` and `Automated ADR` show cumulative `passed/total (%)`, and token/step/tool/duration cells show per-run averages (`avg`).
- Delta columns (`chochin` vs `<competitor>` and `chochin` vs `baseline`) report percentage deltas for tokens/duration and signed diffs for steps/tools.
- If a blind judge omits a criterion (e.g., `Perf / ReDoS` on a trivial guard task), mark that cell `—` and show the actual denominator (e.g., `/ 30`).
