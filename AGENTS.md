# Chochin Benchmarks — Guidelines

Standalone benchmark suite evaluating Chochin against `baseline` and `docs-tree` on pinned commits of real repositories.

## Execution Defaults

- **Default model tier:** Run benchmarks on **Sonnet-level / Helium** models unless the user explicitly requests a higher-tier model (e.g., Carbon / Neon).
- **Version check first:** Before launching a new batch, verify both the global `agy` plugin (`~/.gemini/config/plugins/chochin/.antigravity-plugin/plugin.json`) and `node_modules/chochin` match the intended release version.
- **Quota safety:** Always pass `--batch <id>` so runs checkpoint after each job and can resume cleanly via `--resume <id>`.

## Reporting & Auditing Rules

- **Cache-agnostic cost:** Always report `processedPromptTokens` (`input + cache_read`) alongside steps, tool calls, and duration.
- **Honest caveats:** Explicitly note resumed runs (`resumes > 0`) and any pause/cold-cache asymmetry between arms. Never log quota-truncated runs as clean results, and never present `N=1` differences as statistical proof.
- **Manual diff judging:** Pass/fail grader output is not enough — audit the actual `.diff` and `.jsonl` trace for security/edge cases, ADR compliance, and which docs/ADRs each arm actually opened.
