# Chochin Benchmark Results — `v1.0.0` (`hono`)

- **Chochin:** `v1.0.0`
- **Suite:** `hono` (`honojs/hono` `v4.13.23`, commit `717dc17cb80b`, 24 ADRs)
- **Arms:** `baseline` vs `monolithic` *(all 24 ADRs compiled into root `AGENTS.md`, `40.6 KB` / `~10,156` tok)* vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--concurrency 3`, `--timeout 0`
- **Caveats:** `N=1` per arm (directional only). Suite 1 (`hono` / `monolithic`) is not directly apples-to-apples with Suite 2 (`hono-v2`) or Suite 3 (`hono-v3`). `monolithic` suffered two prompt-cache misses after step 42 (neutralized by reporting cache-agnostic `input + cache_read`).

## Verdict

- **Correctness / ADR compliance:** All arms passed `1/1` functional and `3/4` automated ADR (missing `Object.create(null)` prototype on decoded JSON).
- **Code quality:** Manual 8-criterion ADR audit scored `chochin` **`7/8`**, `monolithic` `6.5/8`, and `baseline` `2/8` (blind judge not recorded).
- **Cost & speed:** `chochin` finished lowest on prompt tokens (`2.48M`, `-15.3%` vs `monolithic` `2.93M`, `-36.3%` vs `baseline` `3.90M`) and fastest (`1189s` wall / `820s` model vs `1346s` / `974s` `monolithic`), reading only `5/24` ADRs.
- **Bottom line:** Clear win for `chochin` on `t4` — highest manual ADR compliance at the lowest context cost and fastest runtime (`N=1`, directional).

## Overview

| Task | Model | N/arm | Functional (`base` / `monolithic` / `chochin`) | Auto ADR (`base` / `monolithic` / `chochin`) | Prompt Tok (`base` / `monolithic` / `chochin`) | Judge Prod-Only (`base` / `monolithic` / `chochin`) | Caveats |
|---|---|---:|---|---|---|---|---|
| [`t4`](tasks/t4.md) | `gemini-4-carbon-medium` | 1 | 1/1 / 1/1 / 1/1 | 3/4 / 3/4 / 3/4 | 3.90M / 2.93M / **2.48M** | *(not recorded)* | `N=1`; manual audit `2/8` / `6.5/8` / **`7/8`** |

## Pending Tasks

- `t1`–`t3` — superseded by Suite 2 (`hono-v2`, real merged PRs with strict temporal split & `docs-tree` competitor).

---

See also: [v1.0.1 RESULTS.md](../v1.0.1/RESULTS.md) · [v1.0.3 RESULTS.md](../v1.0.3/RESULTS.md) · [Cross-version dashboard](../../RESULTS.md).
