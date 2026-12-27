# Chochin Benchmark Results — `1.0.5#2` (`locked broad-on-read: all`, `hono-v3`)

- **Chochin:** `1.0.5#2` (local locked build synced to `~/.gemini/config/plugins/chochin` and `node_modules/chochin`: full `## Decision` inline up to `1,200` chars, path-free briefing lines, generic phrasing, `briefing.broad-files: 30`, and locked default **`briefing.broad-on-read: all`** delivering broad-scoped ADRs during whole-file reads instead of deferring to `PreToolUse` edit-pause denials)
- **Suite:** `hono-v3` (temporal cutoff `v5.0.1` `4768f6665e5f`, **56 path-scoped ADRs**; shared starter `AGENTS.md` + `vitest.local.mjs` across `baseline` and `chochin`; realistic **8,172-line, 20-file prose `docs-tree`** with cross-links and 56/56 invariant parity)
- **Arms:** `baseline` vs `docs-tree` vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--model gemini-helium-medium`, `--concurrency 6`, `--timeout 0`, `--auto-resume`
- **Caveats:** Complete **10/10** suite at **`N=2`/task (20 runs/arm, 60 jobs total, `resumes=0`)** — still a small-sample directional evaluation, not statistical proof. (`l1` Run 1 was rerun once in `hono-v3-v105-2-l1-rerun` replacing an initial `l1` run; `m1` Run 2 `chochin` had a mid-run prompt cache miss on step 17 affecting uncached `input_tokens` only.) All worktrees are pinned strictly at each PR's `baseCommit` (zero post-PR leakage); pre-PR `git log` inspection occurred on `m2` R1 (`chochin` `2`), `r3` R1 (`chochin` `1`), `r3` R2 (`base` `2`, `chochin` `1`), `r4` R2 (`base` `3`), `l3` R1 (`base` `3`, `docs-tree` `5`, `chochin` `1`), and `l3` R2 (`base` `3`, `docs-tree` `2`).

## Verdict

- **Correctness / ADR compliance (`N=2`, 20 runs/arm):** **`chochin` is the ONLY arm at `100%` functional (`20/20`) and `100%` automated ADR (`42/42`)** — extending its clean streak to **`40/40` func & `84/84` ADR** across all `hono-v3` `gemini-helium-medium` runs (`v1.0.4`, `1.0.5#1`, `1.0.5#2`). `baseline` finished `18/20` func & `40/42` ADR (failed `r4` in **both** runs due to `inCharClass`); `docs-tree` finished `20/20` func & `38/42` ADR (`90.5%` — failed `r3` R1 fixture, `l2` `deno.d.ts` `TS2339` in **both** runs, and `l3` R2 preset fixture).
- **Code quality (blind `Gemini Neon High`, 10-task avg sum `/380`):** **`chochin` leads solo 1st overall at `352.0/380` (`92.6%`, `704/760` cum)** — **`+15.0 pts` over `docs-tree` (`337.0/380`)** and **`+21.5 pts` over `baseline` (`330.5/380`)** — winning **both** full 10-task replicates (`348` vs `335`/`322` Run 1; `356` vs `339`/`339` Run 2) and finishing `#1` on both the Regular (`139.0/150`) and Large (`95.5/110`) tiers.
- **Zero edit pauses, zero ADRs opened, and cheapest of ALL THREE arms overall:** Locking `broad-on-read: all` held at **`0` edit pauses (`0/20`), `0` ADR files opened (`0/20`), and just `1` `chochin show` CLI call (`r4` R2)** across all 20 runs. Across the full 10-task `N=2` average, **`chochin` was the cheapest arm at `4.05M` prompt tokens** (`4.06M` R1, `4.04M` R2) — **`-7.9%` cheaper than `docs-tree` (`4.40M`)** and **`-0.4%` cheaper than `baseline` (`4.07M`)**, driven by the Large tier (`l1`–`l3`: **`1.83M` vs `2.06M` `baseline` `-11.1%` and `2.24M` `docs-tree` `-18.4%`**).
- **Bottom line:** Across a full `N=2` 10-task sweep (60 jobs), `1.0.5#2` (`broad-on-read: all`) won every axis simultaneously — sole `100%` func (`20/20`) + `100%` ADR (`42/42`), `#1` blind production quality in both replicates (`+15.0 pts` vs `docs-tree`, `+21.5 pts` vs `baseline`), `0` edit pauses, and lowest prompt-token cost of all three arms (`-7.9%` vs `docs-tree`, `-0.4%` vs `baseline`; `-18.4%` / `-11.1%` on Large).

## Overview (`gemini-helium-medium`, Complete 10/10 `N=2` Sweep · 20 Runs/Arm)

*(Functional & Auto ADR show cumulative counts across both runs; Prompt Tok and Judge Prod-Only show 2-run per-task averages, with tier/total rows summing per-task averages.)*

| Task | Tier / Cat (`N`) | Func (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only (`base` / `docs-tree` / `chochin`) | Key Finding |
|---|---|---|---|---|---|---|
| [`m1`](tasks-2/m1.md) | mini / security (`N=2`) | 2/2 / 2/2 / 2/2 | 4/4 / 4/4 / 4/4 | **135k** / 165k / 191k | 38.0/40 / 38.0/40 / 38.0/40 | 3-way tie both runs (R2 byte-identical across all 3); `0` pauses |
| [`m2`](tasks-2/m2.md) | mini / bugfix (`N=2`) | 2/2 / 2/2 / 2/2 | 2/2 / 2/2 / 2/2 | **76k** / 153k / 105k | 39.5/40 / **40.0/40** / 39.5/40 | Identical exec code both runs (R2 `40/40` tie); **`-31.3%` vs `docs-tree`** |
| [`m3`](tasks-2/m3.md) | mini / bugfix (`N=2`) | 2/2 / 2/2 / 2/2 | 2/2 / 2/2 / 2/2 | **153k** / 165k / 184k | 40.0/40 / 40.0/40 / 40.0/40 | Perfect `40/40` 3-way tie both runs; `0` pauses (R2 `-15.9%` vs `docs-tree`) |
| **Mini (`m1`–`m3`)** | **3 mini (`N=2`)** | 6/6 / 6/6 / 6/6 | 8/8 / 8/8 / 8/8 | **364k** / 483k / 480k | 117.5/120 / **118.0/120** / 117.5/120 | All upstream-grade; `chochin` `-0.7%` vs `docs-tree`, `0` pauses |
| [`r1`](tasks-2/r1.md) | regular / security (`N=2`) | 2/2 / 2/2 / 2/2 | 2/2 / 2/2 / 2/2 | **284k** / 298k / 310k | 38.5/40 / **39.5/40** / **39.5/40** | `chochin` & `docs-tree` tied 1st both runs (`40`/`39` vs `base` `39`/`38`) |
| [`r2`](tasks-2/r2.md) | regular / bugfix (`N=2`) | 2/2 / 2/2 / 2/2 | 6/6 / 6/6 / 6/6 | **325k** / 422k / 343k | 30.0/40 / 27.5/40 / **35.0/40** | **`chochin` solo 1st BOTH runs (`+7.5` vs `docs-tree`, `-18.7%` tok)**; `docs-tree` R2 `O(N²)` bug |
| [`r3`](tasks-2/r3.md) | regular / types (`N=2`) | 2/2 / 2/2 / 2/2 | **6/6** / 5/6 / **6/6** | 609k / **488k** / 595k | **25.5/30** / 22.5/30 / **25.5/30** | `/30` rubric; `chochin` & `base` `6/6` ADR (`docs-tree` missed R1 fixture) |
| [`r4`](tasks-2/r4.md) | regular / security (`N=2`) | 0/2 / **2/2** / **2/2** | 4/6 / **6/6** / **6/6** | **424k** / 463k / 489k | 25.0/40 / 38.5/40 / **39.0/40** | `base` failed func+ADR BOTH runs (`inCharClass`); **`chochin` `#1` (R2 `40/40` & cheapest)** |
| **Regular (`r1`–`r4`)** | **4 regular (`N=2`)** | 6/8 / **8/8** / **8/8** | 18/20 / 19/20 / **20/20** | **1.64M** / 1.67M / 1.74M | 119.0/150 / 128.0/150 / **139.0/150** | **Only `chochin` `20/20` ADR & `#1` quality (`+11.0` vs `docs-tree`, `+20.0` vs `base`)** |
| [`l1`](tasks-2/l1.md) | large / security (`N=2`) | 2/2 / 2/2 / 2/2 | 4/4 / 4/4 / 4/4 | **610k** / 692k / 689k | 31.0/40 / **37.5/40** / 33.5/40 | `docs-tree` 1st; `chochin` 2nd (`-0.5%` vs `docs-tree`, only arm guarding `PreparedRegExpRouter`) |
| [`l2`](tasks-2/l2.md) | large / security (`N=2`) | 2/2 / 2/2 / 2/2 | **6/6** / 4/6 / **6/6** | 655k / **485k** / 521k | **33.5/40** / 27.0/40 / **33.5/40** | **`chochin` tied 1st BOTH runs (`-20.6%` vs `base`); `docs-tree` failed `deno.d.ts` BOTH runs** |
| [`l3`](tasks-2/l3.md) | large / types (`N=2`) | 2/2 / 2/2 / 2/2 | **4/4** / 3/4 / **4/4** | 796k / 1.07M / **623k** | **29.5/30** / 26.5/30 / 28.5/30 | `/30` rubric; **`chochin` `-41.7%` tok / `-46.8%` time vs `docs-tree` (failed R2 ADR), `-21.8%` vs `base`** |
| **Large (`l1`–`l3`)** | **3 large (`N=2`)** | 6/6 / 6/6 / 6/6 | **14/14** / 11/14 / **14/14** | 2.06M / 2.24M / **1.83M** | 94.0/110 / 91.0/110 / **95.5/110** | **`chochin` `#1` quality AND cheapest of all arms (`-18.4%` vs `docs-tree`, `-11.1%` vs `base`)** |
| **Total (`m1`–`l3`)** | **10/10 (`N=2`, 20 runs/arm)** | 18/20 / **20/20** / **20/20** | 40/42 / 38/42 / **42/42** | 4.07M / 4.40M / **4.05M** | 330.5/380 / 337.0/380 / **352.0/380** | **Only `chochin` 100% func+ADR, `#1` quality (`+15.0` vs `docs-tree`), AND cheapest (`-7.9%` / `-0.4%`)** |

---

See also: [`1.0.5#1` (`broad-on-read: skip`) RESULTS](RESULTS-hono-v3.md) · [v1.0.4 `hono-v3` RESULTS](../v1.0.4/RESULTS-hono-v3.md) · [Cross-version dashboard](../../RESULTS.md).
