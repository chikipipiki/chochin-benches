# Chochin Benchmarks

Reproducible evaluation suite for [Chochin](https://github.com/chikipipiki/chochin) comparing coding-agent architectural compliance and prompt-token efficiency across three setups on real open-source pull requests:

1. **`baseline`** — clean pinned target repository (no ADRs or architecture docs).
2. **`docs-tree`** — realistic hierarchical docs tree (`AGENTS.md` → `docs/architecture.md` → `docs/arch/<domain>.md`) compiled with 100% content parity from the same ADRs.
3. **`chochin`** — path-scoped ADRs (`docs/chochin/adr/*.md`) injected just-in-time via Chochin lifecycle hooks.

## Methodology (`hono-v2`)

- **Temporal split (zero leakage):** 30 generalized ADRs are mined strictly from `honojs/hono` commits `<= v5.0.1` (`4768f666`).
- **Unseen real PRs:** Tasks (`e1`–`e6`) are real merged PRs *after* `v5.0.1` (`v5.0.1..v5.0.3`), checked out at each PR's exact `baseCommit`.
- **Deterministic + manual grading:** Automated held-out unit-test patches (`vitest` / `tsc --strict`) + static architectural checks, verified against each PR's `mergedCommit` oracle, paired with manual diff inspection in [RESULTS.md](RESULTS.md).
- **Cache-agnostic token accounting:** Every report tracks processed prompt tokens (`input + cache_read`) alongside raw `totalTokens` and turns so warm vs cold prompt caches don't skew comparisons.

See [RESULTS.md](RESULTS.md) for the cross-version index and comparison table; each Chochin release keeps self-contained reports, write-ups, and raw JSONL traces/diffs under `results/v<version>/`. For how a run works end to end (workspaces, arms, grading, resuming), read [docs/mechanics.md](docs/mechanics.md); the full doc index is in [docs/README.md](docs/README.md).

## Quickstart

Requires **Node 20+**, **git**, and a configured coding-agent harness (currently `agy` with the Chochin plugin installed globally via `agy plugin install https://github.com/chikipipiki/chochin/tree/main/plugins/chochin`).

```sh
npm install
npm run typecheck

# Dry-run workspace isolation, Chochin hook roundtrip, and clean/oracle grader checks
npx tsx scripts/run.ts --suite hono-v2 --tasks e1,e2,e3,e4,e5,e6 --repo /path/to/local/hono --dry-run

# Run a resumable batch across baseline, docs-tree, and chochin
npx tsx scripts/run.ts \
  --suite hono-v2 \
  --tasks e1,e4,e5,e6 \
  --batch hono-v2-main \
  --repo /path/to/local/hono \
  --plugin-source global \
  --model <model> \
  --concurrency 3 \
  --timeout 0

# If quota pauses the batch mid-run, resume completed/paused jobs after reset:
npx tsx scripts/run.ts --resume hono-v2-main
# (or pass --auto-resume to sleep until the reported quota reset and continue automatically)
```

## Repository Layout

- `lib/` — harness driver (`drivers/agy.ts`), workspace isolator, deterministic grader, and Markdown/JSON report generator.
- `scripts/` — CLI runner (`run.ts`), standalone grader (`grade.ts`), docs-tree / monolithic compilers, and git-history survey helper.
- `suites/hono-v2/` — temporal-split `honojs/hono` suite (`overlay/` ADRs, compiled `docs-tree/`, held-out test `patches/`, and `tasks/`).
- `suites/hono/` — earlier v1 synthetic-task pilot suite (kept for historical reference).
- `results/v<version>/` — self-contained per-Chochin-version reports, `RESULTS.md`, and `raw/` `.diff` / `.jsonl` traces (`results/batches/` holds gitignored checkpoints).
- `docs/` — mechanics, blind judging protocol, results template, and (planned) methodology documentation.

## License

Licensed under the [Apache License, Version 2.0](LICENSE).
