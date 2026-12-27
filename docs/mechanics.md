# How the benchmark works (mechanics)

This page explains what actually happens when you run `scripts/run.ts`: what gets created, what the agent sees, how it is measured and how it is graded. It describes the code as it is. For *why* the experiment is designed this way (temporal split, arms, metrics choice), see the methodology doc (planned, see [docs/README.md](README.md)).

## The 30-second version

A **job** is one task run by one agent under one **arm** (a context strategy). For every job the runner:

1. makes a **fresh clone** of the target repo at the task's base commit,
2. layers the arm's context on top (nothing, a docs tree, or Chochin ADRs + hooks),
3. launches the agent headlessly with the task prompt,
4. records the agent's JSON event stream and the resulting `git diff`,
5. **grades** the working tree with deterministic checks (held-out tests + ADR checks),
6. writes JSON/Markdown reports.

```mermaid
flowchart TD
    A["run.ts: jobs = tasks x arms"] --> B["prepareWorkspace<br/>clone repo + checkout baseCommit"]
    B --> C{"arm"}
    C -->|baseline| D["nothing or starter AGENTS.md"]
    C -->|docs-tree| E["copy AGENTS.md + docs/**"]
    C -->|chochin| F["copy overlay (.chochin.yaml, docs/chochin/**)<br/>CHOCHIN_STATE_DIR per run"]
    D --> G["AgyDriver: agy -p prompt<br/>stream-json to results/v<ver>/raw/*.jsonl"]
    E --> G
    F --> G
    G --> H["collectWorkspaceDiff<br/>results/v<ver>/raw/*.diff"]
    H --> I["gradeWorkspace<br/>held-out tests + ADR checks"]
    I --> J["RunRecord"]
    J --> K["results/v<ver>/*.json and *.md"]
```

## 1. Jobs, batches and concurrency

- A **batch** is a set of jobs: every selected task × every selected arm. Default arms are `baseline, docs-tree, chochin` for suites that define a `docsTreeDir` (v2), and `baseline, monolithic, chochin` otherwise (v1).
- Jobs run in a small worker pool (`--concurrency`, default 3). Workers start staggered by 750 ms each so they don't all hit the agent backend at the same instant.
- Because arms of the same task run concurrently, wall-clock times from one batch are comparable to each other but are affected by backend load.
- Each job gets a **run id** `<batch-start-stamp>-<task>-<arm>`, which names its workspace (`.work/<runId>`), its raw log and its diff.
- Batch state is checkpointed to `results/batches/<batchId>.json` (gitignored) after every state change. The checkpoint is what makes quota pauses resumable (see §8).

## 2. Fresh workspace per job

`lib/workspace.ts` → `prepareWorkspace`:

1. Deletes any previous `.work/<runId>` (and its state dir).
2. `git clone --no-hardlinks <repo> .work/<runId>` (a full local clone if `--repo` is a local path; a `--depth 50` clone if it's a URL).
3. `git checkout <task.baseCommit>`. This is the **parent of the PR's merge**, different for each task (falls back to the suite commit when a task has none).
4. Lays the arm's context on top (next section).

Consequences: no state leaks between tasks, arms, or reruns; the source repo you pass in `--repo` is only a clone source and is never modified; the workspace is deleted after grading unless `--keep-work` is set (or the job is paused for quota).

## 3. What each arm adds

| Arm | Added to the clean checkout | How the agent finds it |
|---|---|---|
| `baseline` | Nothing (`hono`/`hono-v2`), or `suite.baselineDir` starter `AGENTS.md` with repo layout + test command and zero architectural rules (`hono-v3`) | Upfront starter guide only (no architectural docs) |
| `docs-tree` | The suite's `docs-tree/` folder (`hono-v2`: compact compiled `AGENTS.md` → `docs/architecture.md` → `docs/arch/*`; `hono-v3`: realistic ~8.2k-line, 20-file handbook under `AGENTS.md`, `docs/*.md`, `docs/subsystems/*.md`, `docs/guides/*.md` with cross-links) | **Pull**: the agent has to read `AGENTS.md` and follow links. Only root `AGENTS.md` is upfront context |
| `chochin` | The suite's `overlay/` folder: starter `AGENTS.md` (in `hono-v3`) + `.chochin.yaml`, `docs/chochin/tags.yaml`, `docs/chochin/adr/*.md` | **Push**: Chochin lifecycle hooks brief the agent on path-scoped ADRs as it reads/edits files |
| `monolithic` *(v1 only)* | Entire ADR set appended to root `AGENTS.md` | Loaded up front, always in context |

**Local test harness (`localTestHarness: true` in `hono-v3`):** When enabled in `suite.json`, `prepareWorkspace` also symlinks `chochin-benches/node_modules` into `.work/<runId>/node_modules` (gitignored in Hono) and copies `lib/vitest.bench.mjs` to a neutral `vitest.local.mjs` (scaffold-excluded) so every arm runs Vitest/`tsc` cleanly on the first try.

Content parity: in `hono-v2` the `docs-tree` files are compiled directly from the ADRs (`scripts/compile-docs-tree.ts`); in `hono-v3` the prose handbook covers 100% of the same 56 architectural invariants naturally inside realistic subsystem and contributor docs with cross-links, so arms differ in delivery mechanism rather than hidden rules.

Chochin-specific setup:

- **`CHOCHIN_STATE_DIR`** is set to a per-run directory (`.work/<runId>-state`). Chochin's per-agent session deduplication state lives there, so one run can never suppress briefings in another.
- **Plugin source** (`--plugin-source`): `global` (default) uses the Chochin plugin already installed in `agy`; `workspace` writes `.agents/plugins.json` in the workspace pointing at a local Chochin checkout (`--chochin-root`, or a sibling `../chochin` is auto-detected).
- `docs-tree` runs must **not** contain `.chochin.yaml`; the dry-run enforces this.

## 4. Running the agent

`lib/drivers/agy.ts` spawns the Antigravity CLI inside the workspace:

```sh
agy -p "<task prompt>" --output-format stream-json --dangerously-skip-permissions \
    [--model <model>] [--effort <level>] [--print-timeout <N>s]
```

- **The prompt is only the task text** (`task.prompt`, a bug-report style description). It does not tell the agent about ADRs, docs, or Chochin; discovering context is part of what's measured.
- `cwd` is the job workspace. For `chochin` jobs the environment also carries `CHOCHIN_STATE_DIR`.
- `--model` is passed straight to `agy`, so it must be a name `agy` accepts (e.g. `gemini-4-carbon-low`, `claude-sonnet-5-5-low`).
- `--timeout 0` (default) means no limit.
- stdout is streamed live to `results/v<version>/raw/<runId>.jsonl`, so you can `tail -f` a run in progress. stderr is appended to that file after the process exits.
- The driver is behind the `AgentDriver` interface (`lib/types.ts`), so other harnesses can be added without touching the runner; `agy` is currently the only one registered.

### Metrics extracted from the event stream

`parseAgyStreamJson` reads the JSONL events:

| Metric | Source |
|---|---|
| steps (`turns`) | count of completed `agent_response` steps |
| tool calls | count of completed `tool` steps |
| tokens | per-step `usage` summed; if the final `result` event carries a `usage`, that overrides the sums |
| **processed prompt tokens** | `input_tokens + cache_read_tokens` |
| status | `ok`, `timeout` (print timeout), `error`, or `paused_quota` (quota/429 text detected) |

Processed prompt tokens, not raw `total_tokens`, is the headline cost metric: it counts what the model had to read whether or not it was served from cache, so a cold cache doesn't make an arm look worse than a warm one. Raw total, output and thinking tokens are reported too.

## 5. Capturing the result

After the agent exits, `collectWorkspaceDiff` runs `git status` / `git diff` in the workspace and writes `results/v<version>/raw/<runId>.diff`. **Scaffold paths are excluded** so injected context never counts as the agent's work: `AGENTS.md`, `.chochin.yaml`, `docs/chochin/`, `docs/architecture.md`, `docs/ARCHITECTURE.md`, `docs/arch/`, `docs/subsystems/`, `docs/guides/`, `docs/security.md`, `docs/testing.md`, `docs/build-and-packaging.md`, `docs/utils-and-internals.md`, `.agents/`, and `vitest.local.mjs`. New (untracked) files are appended as `+++ b/<path>` blocks.

For `chochin` jobs the state dir is also read to produce **telemetry**: which ADR slugs were briefed (`adrsBriefed`, matched strictly against `<overlay>/docs/chochin/adr/<key>.md` so internal keys like `named:*`, `guidance:*`, `write:*`, `listed:*`, `stale:*` are ignored, while `rule:*` stays in `rulesBriefed`) and an estimated briefing size. `docs-tree` has no equivalent push, so the report shows `pull (docs/)`; baseline shows 0.

## 6. Grading

`lib/grader.ts` runs each task's `checks` against the finished workspace. Grading is deterministic and uses no LLM. Every check is either:

- **`functional`**: does the change do what the real PR did? Typically `ctx.runVitest(...)` with the PR's **held-out test patch**, or a `tsc --strict` snippet.
- **`adr`**: does the change respect an architectural rule from an ADR? Typically a small `tsx` script that exercises behavior (e.g. "both routers throw `UnsupportedPathError(route)`") or static checks on the diff (e.g. no `node:*` imports).

Helpers available to a check (`GradeContext`): `readFile`, `exists`, the `diff`, `runTsx(source)`, `runVitest(files, { testPatchPath })`, `runTsc(source)`, and `runPackageTsc(tsconfigRelPath)` (writes a temporary tsconfig inside `workDir` extending a standalone adapter package's `tsconfig.json` with local `hono/*` subpath mappings so adapters like `@hono/deno` type-check cleanly without pnpm workspace symlinks).

Held-out tests, step by step (`runVitest`):

1. The PR's test changes live in `suites/<suite>/patches/*.test.patch` and are **not present in the workspace while the agent works**.
2. At grading time the runner first resets those test files to `HEAD` (so any test edits the agent made can't conflict), then `git apply`s the patch.
3. It runs `vitest` with `lib/vitest.bench.mjs` (which aliases `hono` → `./src/index.ts`, so no `node_modules` is needed in the clone).
4. The original test files are restored afterwards.

Scores: `functional = passed/total`, `adr = passed/total`, plus a per-ADR breakdown. A job's "Failed Checks" column lists the ids of failed checks and the first lines of failure output are printed in the run log.

**Automated scores are not the whole judgment.** They are strict about the behaviors they test and blind to design quality (duplicated logic, unnecessary edits, subtle edge cases). The write-ups in `results/v<version>/RESULTS.md` therefore pair them with a manual read of each `.diff` and the [blind judging protocol](judging.md).

## 7. Reports

When all jobs are done the runner resolves the active Chochin version via `lib/chochin-version.ts`, sorts records by task then arm, and writes into `results/v<version>/`:

- `results/v<version>/<timestamp>-<suite>.json`: full `RunRecord`s (with `chochinVersion`, metrics, every check result, touched files),
- `results/v<version>/<timestamp>-<suite>.md`: summary-by-arm and per-task tables,
- plus the per-job raw trace and diff in `results/v<version>/raw/`,
- and merged per-task detail pages (metrics, trace audits, and unblinded blind-judge verdicts/scorecards staged via `scripts/stage-judge.ts`) in `results/v<version>/tasks/<task>.md` (with exploratory probes in `results/v<version>/probes/`).

Each batch produces its own report pair (so rerunning a task creates a new pair rather than appending). Crisp per-version summaries live in `results/v<version>/RESULTS.md` (or `RESULTS-<suite>.md`, following [results-template.md](results-template.md)), linking each task to `tasks/`, and root `RESULTS.md` provides a single-row-per-sweep executive dashboard.

## 8. Quota pauses and resuming

If the agent output matches a quota error (`RESOURCE_EXHAUSTED`, `429`, "quota reached"), the job is marked `paused_quota`, its workspace is **kept**, the pool stops starting new jobs, and the checkpoint is saved. Then:

- `npx tsx scripts/run.ts --resume <batchId>` re-attaches to the preserved workspace and continues the same agent conversation (`agy --resume <conversationId>` with the prompt "Quota has reset. Continue…"); metrics are merged across the resumed segments.
- `--auto-resume` sleeps until the reported reset (+60 s) and continues by itself.

Completed jobs in a batch are never re-run on resume.

## 9. Dry run (`--dry-run`)

Validates the whole setup without calling any model:

- every arm's workspace builds, and arm invariants hold (e.g. `docs-tree`/`baseline` have no `.chochin.yaml`; `docs-tree` has `AGENTS.md` and its architecture doc),
- for `chochin`: `chochin lint` passes and a simulated read produces a non-empty briefing through the hooks,
- the grader on the **clean base commit must fail** the functional checks (otherwise the held-out tests don't actually test the fix),
- the **oracle** (the real merged PR checked out) must pass 100% of functional and ADR checks (otherwise a check is wrong).

Run this after adding or editing a task.

## 10. Suite layout and helper scripts

```
suites/<suite>/
  suite.json                 repo, pinned commit, domains, overlay/docs-tree/monolithic locations
  tasks/                     one TaskSpec per task: prompt, base/merged commit, expected ADRs, checks
  patches/                   held-out test patches (applied only at grading time)
  baseline/                  optional baseline starter AGENTS.md (hono-v3)
  overlay/                   Chochin arm: starter AGENTS.md (hono-v3), .chochin.yaml, docs/chochin/{tags.yaml,adr/*.md}
  docs-tree/                 docs-tree arm (prose handbook in hono-v3; compiled from ADRs in hono-v2)
  AGENTS.monolithic.md       monolithic arm (compiled from the ADRs)
scripts/
  run.ts                     the runner described above
  grade.ts                   grade an existing workspace directory by hand
  stage-judge.ts             shuffle, strip test hunks, deduplicate, and stage diffs for blind judging
  compile-docs-tree.ts       overlay ADRs -> AGENTS.md + docs/architecture.md + docs/arch/*
  compile-monolithic.ts      overlay ADRs -> AGENTS.monolithic.md
  mine-survey.ts             zero-LLM repo survey used when mining ADRs
```

## 11. Command cheat sheet

```sh
# validate a suite/task end to end, no model calls
npx tsx scripts/run.ts --suite hono-v2 --tasks e2 --repo /path/to/hono --dry-run

# real run: 3 arms x 1 task, results in results/v<version>/
npx tsx scripts/run.ts --suite hono-v2 --tasks e2 --batch hono-v2-e2-run1 \
  --repo /path/to/hono --plugin-source global --model <agy-model> --concurrency 3 --timeout 0

# resume after a quota pause
npx tsx scripts/run.ts --resume hono-v2-e2-run1 [--auto-resume]

# grade a workspace you kept with --keep-work
npx tsx scripts/grade.ts --suite hono-v2 --task e2 --dir .work/<runId>
```

| Flag | Meaning |
|---|---|
| `--suite`, `--tasks a,b` | which suite / tasks (default: all tasks) |
| `--arms baseline,chochin` | restrict arms |
| `--repo` | local path (or URL) of the target repo to clone |
| `--model`, `--effort` | forwarded to `agy` |
| `--concurrency N`, `--timeout S` | parallel jobs; per-run limit (0 = none) |
| `--batch <id>` | name of the checkpoint; use a new id for each rerun |
| `--plugin-source global\|workspace`, `--chochin-root` | how the Chochin plugin is provided |
| `--keep-work` | don't delete workspaces (to inspect or regrade) |
| `--resume <id>`, `--auto-resume` | continue a paused batch |
| `--dry-run` | validate only |

## 12. Known limitations to keep in mind

- **Run-to-run noise is large.** A single run per arm is anecdotal; the e2 reruns showed the passing arm changing between runs. Compare across several runs.
- **Concurrent arms share one backend**, so durations are noisy and a transient stall can inflate one arm.
- **The clone contains future history.** Workspaces are full local clones, so commits after the base (including the PR's merge) exist in `.git`. Nothing in the harness stops an agent from looking; check traces (`results/v<version>/raw/*.jsonl`) for `git log --all`-style commands when a result looks too good.
- **Checks are specific.** They validate the tested behaviors, not every way a change could be wrong or poorly designed; hence the manual diff review.
- **ADR checks are the benchmark author's reading of each ADR**, not an independent oracle. The dry-run oracle only proves they pass on the real fix.
- **Prompt tokens depend on the harness and caching behavior** of the agent backend; treat cross-model comparisons with care and keep the model fixed within a comparison.
