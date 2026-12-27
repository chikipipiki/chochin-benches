# Chochin Benchmark Results — `v1.0.3` (`hono-v2`)

- **Chochin:** `v1.0.3` (`package.json`, `node_modules/chochin`, and global `agy` plugin all aligned at `1.0.3`)
- **Suite:** `hono-v2` (temporal cutoff `v5.0.1` `4768f6665e5f`, 30 ADRs: 29 accepted / 1 superseded)
- **Arms:** `baseline` vs `docs-tree` vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--concurrency 3`, `--timeout 0`
- **Caveats:** Both tasks are `N=1` per arm (directional only). Pre-fix `lib/workspace.ts` telemetry overcounted raw `adrsBriefed` keys (`22` on `e5`, `16` on `e2`); true unique ADR counts (`10` and `6`) are recorded in each task page.

## Verdict

- **Correctness / ADR compliance:** 3-way tie (`100%` functional and automated ADR on both tasks).
- **Code quality:** Blind `Gemini Neon (High)` judge tied `chochin` and `docs-tree` for 1st on both tasks (`28/30` on `e5`, `36/40` on `e2`); `baseline` tied on `e5` (`28/30`) and trailed on `e2` (`30/40`, allocating regex).
- **Cost & speed:** Split by task structure — on 1-file `e5`, `docs-tree` was cheapest (`271k`, `39s`) vs `chochin` (`352k`, `42s`) and `baseline` (`371k`, `65s`); on multi-file `e2`, `chochin` beat `docs-tree` by `-37.7%` (`317k` / `42s` vs `508k` / `54s`), with `baseline` cheapest (`152k`, `32s`).
- **Bottom line:** `chochin` matched `docs-tree` on production quality across both tasks with substantially fewer tokens on the multi-file router task (`e2`) and higher tokens on the trivial 1-file guard (`e5`). (`N=1`)

## Overview

| Task | Model | N/arm | Functional (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only (`base` / `docs-tree` / `chochin`) | Caveats |
|---|---|---:|---|---|---|---|---|
| [`e5`](tasks/e5.md) — `serve-static` `rewriteRequestPath` (`#5756`) | `gemini-helium-medium` | 1 | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 371k / **271k** / 352k | **28/30** / **28/30** / **28/30** | `N=1`; 3-criterion judge; `chochin` `-5.1%` vs `base` |
| [`e2`](tasks/e2.md) — Reject regex backrefs/groups (`#5745`) | `gemini-helium-low` | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | **152k** / 508k / 317k | 30/40 / **36/40** / **36/40** | `N=1`; `chochin` `-37.7%` vs `docs-tree` |

---

See also: [v1.0.4 RESULTS.md](../v1.0.4/RESULTS.md) · [v1.0.1 RESULTS.md](../v1.0.1/RESULTS.md) · [v1.0.0 RESULTS.md](../v1.0.0/RESULTS.md) · [Cross-version dashboard](../../RESULTS.md).
