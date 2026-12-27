# Chochin Benchmark Results — `1.0.5#2` (`locked broad-on-read: all`, `hono-v3`)

- **Chochin:** `1.0.5#2` (local locked build synced to `~/.gemini/config/plugins/chochin` and `node_modules/chochin`: full `## Decision` inline up to `1,200` chars, path-free briefing lines, generic phrasing, `briefing.broad-files: 30`, and locked default **`briefing.broad-on-read: all`** delivering broad-scoped ADRs during whole-file reads instead of deferring to `PreToolUse` edit-pause denials)
- **Suite:** `hono-v3` (temporal cutoff `v5.0.1` `4768f6665e5f`, **56 path-scoped ADRs**; shared starter `AGENTS.md` + `vitest.local.mjs` across `baseline` and `chochin`; realistic **8,172-line, 20-file prose `docs-tree`** with cross-links and 56/56 invariant parity)
- **Arms:** `baseline` vs `docs-tree` vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--model gemini-helium-medium`, `--concurrency 6`, `--timeout 0`, `--auto-resume`
- **Caveats:** Full **10/10** sweep (`N=1`/task, `resumes=0`, directional; `l1` was rerun once in `hono-v3-v105-2-l1-rerun` replacing an initial `l1` run). All worktrees are pinned strictly at each PR's `baseCommit` (zero post-PR leakage); pre-PR `git log` inspection occurred on `m2` (`chochin` `2`), `r3` (`chochin` `1`), and `l3` (`base` `3`, `docs-tree` `5`, `chochin` `1`).

## Verdict

- **Correctness / ADR compliance (10/10):** **`chochin` is the ONLY arm at `100%` functional (`10/10`) and `100%` automated ADR (`21/21`)** — making it `30/30` func & `63/63` ADR across all three `hono-v3` `gemini-helium-medium` sweeps (`v1.0.4`, `1.0.5#1`, `1.0.5#2`). `baseline` finished `9/10` func & `20/21` ADR (failed `r4` func+ADR); `docs-tree` finished `10/10` func & `19/21` ADR (failed `r3` `declaration-emit` fixture and `l2` `deno.d.ts` `TS2339`).
- **Code quality (blind `Gemini Neon High`):** **`chochin` leads solo 1st overall at `348/380` (`91.6%`)** — **`+13 pts` over `docs-tree` (`335/380`)** and **`+26 pts` over `baseline` (`322/380`)**, leading both the Regular tier (`139/150` vs `126`/`117`) and the Large tier (`93/110` vs `92`/`89`).
- **Zero edit pauses, zero ADRs opened, cheapest on Large & nearly `baseline`-level overall:** Locking `broad-on-read: all` produced **`0` edit pauses, `0` ADR file opens, and `0` CLI calls across all 10/10 tasks** (down from `12` edit pauses in `1.0.5#1` `skip`). Cumulative prompt tokens dropped to **`4.06M`** — **`-8.2%` cheaper than `docs-tree` (`4.42M`)**, `-7.7%` cheaper than `1.0.5#1` (`4.40M`), and only **`+3.5%` above `baseline` (`3.92M`)** across all 10 tasks. On Large tasks (`l1`–`l3`), **`chochin` was the cheapest of all three arms (`1.84M` vs `2.02M` `baseline` `-9.0%` and `2.04M` `docs-tree` `-10.0%`)**.
- **Bottom line:** `broad-on-read: all` eliminated 100% of edit-pause denials (`0/10`), kept `chochin` as the sole `10/10` func + `21/21` ADR arm and `#1` in blind quality (`348/380`), and delivered `-8.2%` lower prompt tokens than `docs-tree` (`+3.5%` vs `baseline`, and `-9.0%` vs `baseline` on Large tasks).

## Overview (`gemini-helium-medium`, 10/10 Locked `broad-on-read: all` Sweep)

| Task | Tier / Cat | Func (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only (`base` / `docs-tree` / `chochin`) | Key Finding |
|---|---|---|---|---|---|---|
| [`m1`](tasks-2/m1.md) | mini / security | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | **111k** / 203k / 187k | 37/40 / 37/40 / 37/40 | 3-way tie (`base`=`chochin` identical); `-7.4%` vs `docs-tree`, `0` pauses |
| [`m2`](tasks-2/m2.md) | mini / bugfix | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | **77k** / 160k / 128k | 39/40 / **40/40** / 39/40 | Identical exec code (1-pt comment nit); `-19.8%` vs `docs-tree`, `0` pauses |
| [`m3`](tasks-2/m3.md) | mini / bugfix | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 192k / **158k** / 222k | 40/40 / 40/40 / 40/40 | 3-way tie; `0` pauses (extra steps from `rg` fallback & test re-edit) |
| **Mini (`m1`–`m3`)** | **3 mini** | 3/3 / 3/3 / 3/3 | 4/4 / 4/4 / 4/4 | **380k** / 521k / 538k | 116/120 / **117/120** / 116/120 | All upstream-grade; `0` edit pauses across all 3 mini tasks |
| [`r1`](tasks-2/r1.md) | regular / security | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 316k / 348k / **227k** | 39/40 / **40/40** / **40/40** | **`chochin` tied 1st & cheapest (`-34.9%` vs `docs-tree`, `-28.3%` vs `base`)** |
| [`r2`](tasks-2/r2.md) | regular / bugfix | 1/1 / 1/1 / 1/1 | 3/3 / 3/3 / 3/3 | **282k** / 559k / 318k | 28/40 / 28/40 / **35/40** | **`chochin` solo 1st (`+7`), `-43.1%` vs `docs-tree`, `8` steps = `base`** |
| [`r3`](tasks-2/r3.md) | regular / types | 1/1 / 1/1 / 1/1 | **3/3** / 2/3 / **3/3** | **531k** / 553k / 615k | 25/30 / 20/30 / **26/30** | `/30` rubric; **`chochin` solo 1st** (`docs-tree` missed `declaration-emit` fixture) |
| [`r4`](tasks-2/r4.md) | regular / security | 0/1 / **1/1** / **1/1** | 2/3 / **3/3** / **3/3** | **394k** / 401k / 527k | 25/40 / **38/40** / **38/40** | `base` failed func+ADR (`inCharClass`); `chochin` tied 1st, `0` pauses |
| **Regular (`r1`–`r4`)** | **4 regular** | 3/4 / **4/4** / **4/4** | 9/10 / 9/10 / **10/10** | **1.52M** / 1.86M / 1.69M | 117/150 / 126/150 / **139/150** | **Only `chochin` 10/10 ADR, `#1` quality (`+13` vs `docs-tree`), `-9.4%` vs `docs-tree`** |
| [`l1`](tasks-2/l1.md) | large / security | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 706k / **640k** / 790k | 24/40 / **36/40** / 30/40 | `docs-tree` 1st; `chochin` 2nd (linear-time + `PreparedRegExpRouter`); `base` `O(N²)` |
| [`l2`](tasks-2/l2.md) | large / security | 1/1 / 1/1 / 1/1 | **3/3** / 2/3 / **3/3** | 506k / **443k** / 447k | **35/40** / 26/40 / **35/40** | **`chochin` tied 1st (`-11.7%` vs `base`); `docs-tree` failed `deno.d.ts` `TS2339`** |
| [`l3`](tasks-2/l3.md) | large / types | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 807k / 959k / **600k** | **30/30** / **30/30** / 28/30 | `/30` rubric; **`chochin` cheapest & fastest (`-37.4%` vs `docs-tree`, `-25.7%` vs `base`)** |
| **Large (`l1`–`l3`)** | **3 large** | 3/3 / 3/3 / 3/3 | **7/7** / 6/7 / **7/7** | 2.02M / 2.04M / **1.84M** | 89/110 / 92/110 / **93/110** | **`chochin` `#1` quality AND cheapest of all arms (`-10.0%` vs `docs-tree`, `-9.0%` vs `base`)** |
| **Total (`m1`–`l3`)** | **10/10 tasks** | 9/10 / **10/10** / **10/10** | 20/21 / 19/21 / **21/21** | **3.92M** / 4.42M / 4.06M | 322/380 / 335/380 / **348/380** | **Only `chochin` 100% func+ADR, `#1` quality (`+13` vs `docs-tree`), `-8.2%` vs `docs-tree`, `+3.5%` vs `base`** |

---

See also: [`1.0.5#1` (`broad-on-read: skip`) RESULTS](RESULTS-hono-v3.md) · [v1.0.4 `hono-v3` RESULTS](../v1.0.4/RESULTS-hono-v3.md) · [Cross-version dashboard](../../RESULTS.md).
