# Documentation

| Doc | Status | What it covers |
|---|---|---|
| [mechanics.md](mechanics.md) | written | How a run works end to end: workspaces, arms, agent driver, metrics, grading, reports, resuming, dry-run, commands, known limitations |
| methodology.md | planned | Why the experiment is designed this way: temporal split and zero leakage, ADR mining, arms and content parity, task selection, metric choices, how to read results |
| adding-a-task.md | planned | Step-by-step: pick a PR, write the `TaskSpec`, build the held-out patch, write ADR checks, verify with `--dry-run` |
| adding-a-suite.md | planned | Mining ADRs for a new repo, compiling the docs-tree/monolithic arms, `suite.json` |
| adding-a-driver.md | planned | Implementing `AgentDriver` for another harness |

Results are not documented here; see [RESULTS.md](../RESULTS.md) (index + cross-version comparison) and per-version folders under `results/v<version>/` (e.g. [v1.0.0](../results/v1.0.0/RESULTS.md), [v1.0.1](../results/v1.0.1/RESULTS.md)).
