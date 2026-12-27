# Documentation

| Doc | Status | What it covers |
|---|---|---|
| [mechanics.md](mechanics.md) | written | How a run works end to end: workspaces, arms, agent driver, metrics, grading, reports, resuming, dry-run, commands, known limitations |
| [judging.md](judging.md) | written | Blind LLM judging protocol: `scripts/stage-judge.ts` staging, production-only test stripping, deduplicated identical-diff scoring, stronger-tier read-only judges, rubric, and persisting verdicts inside `results/v<version>/tasks/` (and `probes/`) |
| [results-template.md](results-template.md) | written | Canonical three-level Markdown template: root `RESULTS.md` dashboard, crisp per-version `RESULTS*.md` summaries, and merged per-task `tasks/*.md` detail pages |
| methodology.md | planned | Why the experiment is designed this way: temporal split and zero leakage, ADR mining, arms and content parity, task selection, metric choices, how to read results |
| adding-a-task.md | planned | Step-by-step: pick a PR, write the `TaskSpec`, build the held-out patch, write ADR checks, verify with `--dry-run` |
| adding-a-suite.md | planned | Mining ADRs for a new repo, compiling the docs-tree/monolithic arms, `suite.json` |
| adding-a-driver.md | planned | Implementing `AgentDriver` for another harness |

Results are not documented here; see [RESULTS.md](../RESULTS.md) (index + cross-version comparison) and per-version folders under `results/v<version>/` (e.g. [v1.0.0](../results/v1.0.0/RESULTS.md), [v1.0.1](../results/v1.0.1/RESULTS.md), [v1.0.3](../results/v1.0.3/RESULTS.md), [v1.0.4 `hono-v2`](../results/v1.0.4/RESULTS.md), [v1.0.4 `hono-v3`](../results/v1.0.4/RESULTS-hono-v3.md), [v1.0.5 `hono-v3`](../results/v1.0.5/RESULTS-hono-v3-2.md)).
