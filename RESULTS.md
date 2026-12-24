# Chochin Benchmark Results

Self-contained results organized by **Chochin release version** under `results/v<version>/` (each folder holds its `RESULTS.md`, report `.json`/`.md` pairs, and `raw/*.{diff,jsonl}`).

Arms compared across evaluations:

- **`baseline`** — clean pinned repository (no ADRs, no `AGENTS.md`).
- **`monolithic`** *(Suite 1 / `hono`)* — all mined ADRs compiled into root `AGENTS.md` (upfront).
- **`docs-tree`** *(Suite 2 / `hono-v2`)* — realistic hierarchical docs: root `AGENTS.md` (`~106` tok) → `docs/architecture.md` → 8 domain slices under `docs/arch/` (100% content parity, pull-based).
- **`chochin`** — exact same ADRs injected just-in-time by path scope via Chochin hooks (`CHOCHIN_STATE_DIR` isolated per run).

## Versions

- **[v1.0.0 — Suite `hono`](results/v1.0.0/RESULTS.md):** task `t4` (`gemini-4-carbon-medium`, `baseline` vs `monolithic` vs `chochin`).
- **[v1.0.1 — Suite `hono-v2`](results/v1.0.1/RESULTS.md):** real merged PRs `e1`, `e2`, `e3`, `e4`, `e6` (`e5` pending), `baseline` vs `docs-tree` vs `chochin`.
- **[v1.0.3 — Suite `hono-v2`](results/v1.0.3/RESULTS.md):** `e5` (`gemini-helium-medium`) and `e2` (`gemini-helium-low`), `baseline` vs `docs-tree` vs `chochin`.
- **[v1.0.4 — Suite `hono-v2`](results/v1.0.4/RESULTS.md):** full `e1`–`e6` sweep on `gemini-helium-medium` (plus initial `e2` on `gemini-helium-low`), `baseline` vs `docs-tree` vs `chochin`.

## Cross-Version Comparison

> **Caveats:** Every single-task cell below is small-sample (`N=1` for `t4`, `e3`, `e4`, `e6`; `N=4` for `e1`; `N=3` for `e2`) — treat differences as directional, not statistical proof. **`v1.0.0` (`hono` / `t4`, `monolithic`) and `v1.0.1` (`hono-v2`, `docs-tree`) are not directly apples-to-apples** because the suite, competitor arm, and model tier changed between versions. Prompt tokens = cache-agnostic `processedPromptTokens` (`input + cache_read`).

| Chochin | Suite | Task(s) | Model | N/arm | Functional (`base` / `comp` / `chochin`) | Auto ADR (`base` / `comp` / `chochin`) | Avg Prompt Tok (`base` / `comp` / `chochin`) | Notes |
|---|---|---|---|---:|---|---|---|---|
| [`v1.0.0`](results/v1.0.0/RESULTS.md) | `hono` | `t4` | `gemini-4-carbon-medium` | 1 | 100% / 100% / 100% | 75% / 75% / 75% | 3.90M / 2.93M / **2.48M** | Competitor = `monolithic`. Manual audit: `2/8` / `6.5/8` / **`7/8`**. |
| [`v1.0.1`](results/v1.0.1/RESULTS.md) | `hono-v2` | `e1` | `claude-sonnet-5-5-low` | 4 | 50% / 100% / 100% | 88% / 100% / 100% | **84k** / 199k / 143k | Competitor = `docs-tree`. 2/4 `baseline` runs broke `SmartRouter` fallback. |
| [`v1.0.1`](results/v1.0.1/RESULTS.md) | `hono-v2` | `e2` | `claude-sonnet-5-5-low` | 3 | 67% / 67% / 100% | 100% / 83% / 100% | 115k / **92k** / 139k | Competitor = `docs-tree`. Only `chochin` passed all 3 runs. |
| [`v1.0.1`](results/v1.0.1/RESULTS.md) | `hono-v2` | `e3` | `gemini-4-carbon-low` | 1 | 100% / 100% / 100% | 100% / 100% / 100% | 5.54M / 4.69M / **2.96M** | Competitor = `docs-tree`. `-36.9%` vs `docs-tree`, `-46.6%` vs `baseline`. |
| [`v1.0.1`](results/v1.0.1/RESULTS.md) | `hono-v2` | `e4` | `gemini-4-carbon-low` | 1 | 100% / 100% / 100% | 100% / 100% / 100% | 4.60M / 4.68M / **3.74M** | Competitor = `docs-tree`. `-20.1%` vs `docs-tree`, `-18.7%` vs `baseline`. |
| [`v1.0.1`](results/v1.0.1/RESULTS.md) | `hono-v2` | `e6` | `gemini-4-carbon-low` | 1 | 100% / 100% / 100% | 100% / 100% / 100% | 6.69M / **3.94M** / 5.55M | Competitor = `docs-tree`. All 3 arms had `resumes=1` (weekly quota pause Dec 17 → Dec 23). |
| [`v1.0.3`](results/v1.0.3/RESULTS.md) | `hono-v2` | `e5` | `gemini-helium-medium` | 1 | 100% / 100% / 100% | 100% / 100% / 100% | 371k / **271k** / 352k | Competitor = `docs-tree`. First `e5` run; Neon judge prod-only tie (`28/30` all 3). |
| [`v1.0.3`](results/v1.0.3/RESULTS.md) | `hono-v2` | `e2` | `gemini-helium-low` | 1 | 100% / 100% / 100% | 100% / 100% / 100% | **152k** / 508k / 317k | Competitor = `docs-tree`. `chochin` `-37.7%` prompt tok vs `docs-tree`; Neon judge prod-only `30 / 36 / 36` (`docs-tree` wrote unrequested tests). |
| [`v1.0.4`](results/v1.0.4/RESULTS.md) | `hono-v2` | `e1` | `gemini-helium-medium` | 1 | 100% / 100% / 100% | 100% / 100% / 100% | **1.00M** / 1.15M / 1.17M | Competitor = `docs-tree`. Neon judge prod-only `23 / 35 / 33` (`/40`); both ADR arms crushed `baseline` (`O(n²)` backtracking + 4× duplicated throw). |
| [`v1.0.4`](results/v1.0.4/RESULTS.md) | `hono-v2` | `e2` | `gemini-helium-low` | 1 | 100% / 100% / 0% | 100% / 100% / 100% | **237k** / 394k / 370k | Competitor = `docs-tree`. First `v1.0.4` live run (hooks/telemetry clean); `chochin` failed `/:x{[\1a]+}` via `[...]` char-class tracking. Neon judge prod-only `31 / 38 / 28`. |
| [`v1.0.4`](results/v1.0.4/RESULTS.md) | `hono-v2` | `e2` | `gemini-helium-medium` | 1 | 0% / 0% / 0% | 100% / 100% / 100% | 804k / 551k / **548k** | Competitor = `docs-tree`. All 3 arms failed `/:x{[\1a]+}` via `[...]` tracking; Neon judge 3-way tie `34 / 34 / 34`; `chochin` cheapest (`-31.9%` vs `base`). |
| [`v1.0.4`](results/v1.0.4/RESULTS.md) | `hono-v2` | `e3` | `gemini-helium-medium` | 1 | 100% / 100% / 100% | 100% / 100% / 100% | 367k / **286k** / 405k | Competitor = `docs-tree`. Neon judge prod-only `16 / 29 / 29` (`/30`); `baseline` violated middleware isolation (`../jwt/jwt` import). |
| [`v1.0.4`](results/v1.0.4/RESULTS.md) | `hono-v2` | `e4` | `gemini-helium-medium` | 1 | 100% / 100% / 100% | 100% / 100% / 100% | 551k / **506k** / 846k | Competitor = `docs-tree`. Neon judge prod-only `34 / 17 / 34` (`/40`); `docs-tree` shipped infinite-loop DoS on trailing `;`. |
| [`v1.0.4`](results/v1.0.4/RESULTS.md) | `hono-v2` | `e5` | `gemini-helium-medium` | 1 | 100% / 100% / 100% | 100% / 100% / 100% | 476k / **302k** / 398k | Competitor = `docs-tree`. Neon judge prod-only `37 / 35 / 36` (`/40`, unsolicited tests stripped); `chochin` `-16.3%` prompt tok vs `baseline`. |
| [`v1.0.4`](results/v1.0.4/RESULTS.md) | `hono-v2` | `e6` | `gemini-helium-medium` | 1 | 100% / 100% / 100% | 100% / 100% / 100% | 708k / **608k** / 826k | Competitor = `docs-tree`. Neon judge prod-only `31 / 34 / 29` (`/40`, unsolicited tests stripped); `chochin` omitted `Deno.realPath` in `deno.d.ts`. |
