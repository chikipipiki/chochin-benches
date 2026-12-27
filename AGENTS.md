# Chochin Benchmarks — Guidelines

Standalone benchmark suite evaluating Chochin against `baseline` and `docs-tree` on pinned commits of real repositories.

## Execution Defaults

- **Default model tier:** Run benchmarks on **Sonnet-level / Helium** models unless the user explicitly requests a higher-tier model (e.g., Carbon / Neon).
- **Version check first:** Before launching a new batch, verify both the global `agy` plugin (`~/.gemini/config/plugins/chochin/.antigravity-plugin/plugin.json`) and `node_modules/chochin` match the intended release version.
- **Quota safety:** Always pass `--batch <id>` so runs checkpoint after each job and can resume cleanly via `--resume <id>`.

## Reporting & Auditing Rules

- **Cache-agnostic cost:** Always report `processedPromptTokens` (`input + cache_read`) alongside steps, tool calls, and duration.
- **Honest caveats:** Explicitly note resumed runs (`resumes > 0`) and any pause/cold-cache asymmetry between arms. Never log quota-truncated runs as clean results, and never present `N=1` differences as statistical proof.
- **Mandatory post-batch completion checklist (do not skip):** A benchmark run/batch is **not complete** until all five steps are finished in the same pass:
  1. Audit `.jsonl` traces (`git_snoop`, stray `chochin` CLI calls, docs/ADRs opened, test commands).
  2. Stage every task via `scripts/stage-judge.ts` (never auto-skip identical diffs; use `impl-shared.diff` when identical).
  3. Run independent read-only blind judges following [docs/judging.md](docs/judging.md).
  4. Write each task's merged detail page to `results/v<version>/tasks/<task>.md` (or `tasks/<suite>-<task>.md` for multi-suite versions; `probes/<probe>.md` for exploratory probes) combining the full Metrics table, Diff & Trace Audit, and full unblinded Blind Judge Verdict + label mapping/hashes.
  5. Immediately update **both** the crisp per-version summary (`results/v<version>/RESULTS.md` or `RESULTS-<suite>.md` per [docs/results-template.md](docs/results-template.md), linking each task to `tasks/`) **and** the root executive dashboard ([RESULTS.md](RESULTS.md), one rollup row per `(version, suite, model)`).
- **Test hunks in judging:** Both `hono-v2` and `hono-v3` grade functional behavior deterministically against held-out upstream `.test.patch` files (`runVitest` resets agent test edits on patched files). `stage-judge.ts` strips `*.test.*`/`*.spec.*` hunks so blind judges score production code only (preserving ADR-required build fixtures such as `build/declaration-emit.test.ts` and `build/fixtures/**` on `e3`, `r3`, and `l3`).
