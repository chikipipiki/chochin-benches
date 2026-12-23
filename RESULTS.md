# Chochin Benchmark Results

Reproducible evaluations comparing three context strategies on identical tasks against pinned commits:

- **`baseline`** — clean repository (no ADRs, no `AGENTS.md`).
- **`monolithic`** *(Suite 1)* — all mined ADRs compiled into root `AGENTS.md` (loaded up front).
- **`docs-tree`** *(Suite 2)* — realistic hierarchical docs: concise root `AGENTS.md` (`~106` tok) → `docs/architecture.md` → 8 domain slices under `docs/arch/` (100% content parity with Chochin, pull-based).
- **`chochin`** — exact same ADRs injected just-in-time by path scope via Chochin hooks (`CHOCHIN_STATE_DIR` isolated per run).


---

- **[Suite v1 — `hono`](RESULTS-v1.md):** task `t4` (`gemini-4-carbon-medium`, monolithic vs chochin vs baseline).
- **[Suite v2 — `hono-v2`](RESULTS-v2.md):** real merged PRs `e1`–`e6`, sorted by task (`e1`, `e2`, `e3`, `e4`, `e6` done; `e5` pending), with the `docs-tree` competitor.
