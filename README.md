# Chochin Benchmarks

Reproducible evaluation suite for [Chochin](https://github.com/chikipipiki/chochin) comparing coding-agent architectural compliance and prompt-token efficiency across three setups on real open-source pull requests:

1. **`baseline`** — clean pinned target repository (`hono-v3`: minimal starter `AGENTS.md` with repo map + test command and zero architectural rules; `hono-v2`: no `AGENTS.md`).
2. **`docs-tree`** — pull-based hierarchical engineering docs (`hono-v3`: realistic ~8.2k-line, 20-file handbook with cross-links covering all 56 invariants; `hono-v2`: compact 8-slice compiled ADR tree).
3. **`chochin`** — path-scoped ADRs (`docs/chochin/adr/*.md`) injected just-in-time via Chochin lifecycle hooks (`hono-v3`: same starter `AGENTS.md` + 56 ADRs).

## Methodology (`hono-v3` & `hono-v2`)

- **Temporal split (zero leakage):** All ADRs (`hono-v3`: 56 ADRs; `hono-v2`: 30 ADRs) are mined strictly from `honojs/hono` commits `<= v5.0.1` (`4768f666`).
- **Unseen real PRs:** Tasks (`hono-v3`: 10 PRs across `m1`–`m3` mini, `r1`–`r4` regular, `l1`–`l3` large; `hono-v2`: `e1`–`e6`) are real merged PRs *after* `v5.0.1`, checked out at each PR's exact `baseCommit`.
- **Controlled `hono-v3` harness:** Shares a minimal starter `AGENTS.md` and neutral local Vitest harness (`vitest.local.mjs` + `node_modules` symlink) across arms so results measure architectural context delivery rather than folder-hunting or test-runner config thrashing.
- **Deterministic + blind LLM judging:** Automated held-out upstream unit-test patches (`vitest` / `tsc --strict`) + static/behavioral ADR checks, verified against each PR's `mergedCommit` oracle, paired with anonymized production-only blind reviews staged via `scripts/stage-judge.ts` and persisted alongside full metrics and trace audits in `results/v<version>/tasks/` (indexed from [RESULTS.md](RESULTS.md)).
- **Cache-agnostic token accounting:** Every report tracks processed prompt tokens (`input + cache_read`) alongside raw `totalTokens` and turns so warm vs cold prompt caches don't skew comparisons.

See [RESULTS.md](RESULTS.md) for the cross-version index and comparison table; each Chochin release keeps self-contained reports, write-ups, and raw JSONL traces/diffs under `results/v<version>/`. For how a run works end to end (workspaces, arms, grading, resuming), read [docs/mechanics.md](docs/mechanics.md); the full doc index is in [docs/README.md](docs/README.md).

## Quickstart

Requires **Node 20+**, **git**, and a configured coding-agent harness (currently `agy` with the Chochin plugin installed globally via `agy plugin install https://github.com/chikipipiki/chochin/tree/main/plugins/chochin`).

```sh
npm install
npm run typecheck

# Dry-run workspace isolation, Chochin hook roundtrip, and clean/oracle grader checks
npx tsx scripts/run.ts --suite hono-v3 --repo /path/to/local/hono --dry-run

# Run a resumable batch across baseline, docs-tree, and chochin
npx tsx scripts/run.ts \
  --suite hono-v3 \
  --tasks m1,m2,m3,r1,r2 \
  --batch hono-v3-wave1 \
  --repo /path/to/local/hono \
  --plugin-source global \
  --model <model> \
  --concurrency 6 \
  --timeout 0 \
  --auto-resume

# If quota pauses the batch mid-run, resume completed/paused jobs after reset:
npx tsx scripts/run.ts --resume hono-v3-wave1

# Stage anonymized production-only diffs for blind judging
npx tsx scripts/stage-judge.ts \
  --suite hono-v3 --task r2 \
  --raw-dir results/v1.0.4/raw --prefix <timestamp>-r2 \
  --out /tmp/judge-r2
```

## Repository Layout

- `lib/` — harness driver (`drivers/agy.ts`), workspace isolator, deterministic grader, and Markdown/JSON report generator.
- `scripts/` — CLI runner (`run.ts`), standalone grader (`grade.ts`), blind-judge diff stager (`stage-judge.ts`), docs-tree / monolithic compilers, and git-history survey helper.
- `suites/hono-v3/` — current controlled 10-task `honojs/hono` suite (`baseline/` starter `AGENTS.md`, `overlay/` 56 ADRs, realistic ~8.2k-line `docs-tree/`, held-out test `patches/`, and `tasks/` `m1`–`l3`).
- `suites/hono-v2/` — historical v2 temporal-split suite (`e1`–`e6`, 30 ADRs, compact compiled `docs-tree/`).
- `suites/hono/` — earlier v1 synthetic-task pilot suite (kept for historical reference).
- `results/v<version>/` — self-contained per-Chochin-version reports, crisp `RESULTS*.md` summaries, merged per-task `tasks/` pages (metrics + trace audits + blind-review verdicts), exploratory `probes/`, and `raw/` `.diff` / `.jsonl` traces (`results/batches/` holds gitignored checkpoints).
- `docs/` — mechanics, blind judging protocol, results template, and (planned) methodology documentation.

## License

Licensed under the [Apache License, Version 2.0](LICENSE).
