# Chochin Benchmark Results

Executive rollup across Chochin release versions. Each sweep links to its per-version summary and merged per-task pages (metrics, trace audits, and full unblinded blind-judge verdicts). Raw artifacts (`raw/*.{diff,jsonl}` and report `.json`/`.md` pairs) remain untouched under `results/v<version>/`.

## Latest Verdict — `1.0.5#2` (`locked broad-on-read: all`, `hono-v3`)

*10/10 complete at `N=2`/task (20 runs/arm, 60 jobs total; `l1` R1 rerun once) · `agy` / `gemini-helium-medium` · [Full `1.0.5#2` Summary](results/v1.0.5/RESULTS-hono-v3-2.md)*

- **Only arm at 100% functional (`20/20`) and 100% automated ADR (`42/42`):** `baseline` finished `18/20` func & `40/42` ADR (failed `r4` in both runs); `docs-tree` finished `20/20` func & `38/42` ADR (failed `r3` R1 fixture, `l2` `deno.d.ts` `TS2339` in both runs, and `l3` R2 preset fixture). Across all `hono-v3` `gemini-helium-medium` runs (`v1.0.4`, `1.0.5#1`, `1.0.5#2`), `chochin` is **`40/40` func and `84/84` ADR**.
- **#1 blind production code quality in both replicates (`352.0/380`, `92.6%`; `704/760` cum):** Leads `docs-tree` by **`+15.0 pts`/sweep** (`337.0/380`) and `baseline` by **`+21.5 pts`/sweep** (`330.5/380`), winning both full 10-task replicates (`348` & `356/380`) and finishing `#1` on both the Regular (`139.0/150`) and Large (`95.5/110`) tiers.
- **Zero edit pauses, zero ADRs opened, and cheapest of ALL THREE arms overall:** Locking `broad-on-read: all` held at **`0` edit pauses (`0/20`), `0` ADR file opens (`0/20`), and `1` `chochin show` CLI call (`r4` R2)**. Across the 10-task `N=2` average, **`chochin` finished cheapest at `4.05M` prompt tokens** (`4.06M` R1, `4.04M` R2) — **`-7.9%` vs `docs-tree` (`4.40M`)**, **`-0.4%` vs `baseline` (`4.07M`)**, and **`-18.4%` vs `docs-tree` / `-11.1%` vs `baseline` on Large `l1`–`l3` (`1.83M` vs `2.24M`/`2.06M`)**.

## Arms

- **`baseline`** — clean pinned repo (`hono-v3`: minimal starter `AGENTS.md` with repo layout + test command, zero architectural rules; `hono-v2`: no `AGENTS.md`).
- **`docs-tree`** — pull-based hierarchical docs (`hono-v3`: realistic 8,172-line, 20-file prose handbook with cross-links and 56/56 invariant parity; `hono-v2`: compact 8-slice ADR tree).
- **`chochin`** — identical ADRs delivered just-in-time by path scope via Chochin hooks (`CHOCHIN_STATE_DIR` isolated per run).

## Complete Suite Sweeps

> **Caveats:** Small-sample sweeps (`N=1` or `N=2` per task — directional, not statistical proof). `hono-v3` (`10` tasks, `56` ADRs) and `hono-v2` (`6` tasks, `30` ADRs) are not directly apples-to-apples. `Prompt Tok` = 10-task (or 6-task) sum of per-task average cache-agnostic `processedPromptTokens` (`input + cache_read`, `base / docs-tree / chochin`).

| Chochin | Suite | Model | Tasks | Func (`base / docs-tree / chochin`) | ADR (`base / docs-tree / chochin`) | Blind Quality (`base / docs-tree / chochin`) | Prompt Tok (`base / docs-tree / chochin`) | Notes & Link |
|---|---|---|---|---|---|---|---|---|
| **`1.0.5#2` (`broad-on-read: all`)** | `hono-v3` | `gemini-helium-medium` | `m1`–`l3` (`10/10`, `N=2`) | 18/20 / **20/20** / **20/20** | 40/42 / 38/42 / **42/42** | 330.5 / 337.0 / **352.0** (`/380`) | 4.07M / 4.40M / **4.05M** | Locked default (`20` runs/arm); **`0` pauses, `0` ADRs, `1` CLI**; **cheapest overall** (`-7.9%` vs `docs-tree`, `-0.4%` vs `base`; `-18.4%` / `-11.1%` on `l1`–`l3`). [Summary](results/v1.0.5/RESULTS-hono-v3-2.md) |
| `1.0.5#1` (`broad-on-read: skip`) | `hono-v3` | `gemini-helium-medium` | `m1`–`l3` (`10/10`, `N=1`) | 9/10 / **10/10** / **10/10** | 19/21 / 19/21 / **21/21** | 326 / 325 / **354** (`/380`) | **3.86M** / 4.64M / 4.40M | Full `## Decision` inline (`skip` caused 12 edit pauses = 73% of gap vs `base`); `0` ADRs opened; `-5.2%` vs `docs-tree` (`-24.0%` on `l1`–`l3`). [Summary](results/v1.0.5/RESULTS-hono-v3.md) |
| `v1.0.4` | `hono-v3` | `gemini-helium-medium` | `m1`–`l3` (`10/10`, `N=1`) | 9/10 / **10/10** / **10/10** | 18/21 / 20/21 / **21/21** | 315 / 336 / **354** (`/380`) | **3.53M** / 3.85M / 4.07M | Only `chochin` 100% func+ADR; large tier (`l1`–`l3`) `98/110` & `-11.7%` vs `docs-tree`. [Summary](results/v1.0.4/RESULTS-hono-v3.md) |
| `v1.0.4` | `hono-v2` | `gemini-helium-medium` | `e1`–`e6` (`6/6`, `N=1`) | 5/6 / 5/6 / 5/6 | 11/11 / 11/11 / 11/11 | 175 / 184 / **195** (`/230`) | 3.91M / **3.40M** / 4.19M | `#1` blind quality (`docs-tree` infinite-loop DoS on `e4`, `base` isolation fail on `e3`). [Summary](results/v1.0.4/RESULTS.md) |

## Partial & Historical Runs

Earlier single-task calibrations, cross-model spot checks, and exploratory probes (kept out of the main sweep comparison above):

- **`v1.0.5` probes:** [Probe 1 — First-sentence briefings](results/v1.0.5/probes/probe-1-first-sentence.md) (`r1`, `r3`, `l2` — surfaced sentence-1 truncation hiding `deno.d.ts` on `l2`).
- **`v1.0.4` partial runs:** [`hono-v3` `claude-sonnet-5-5-medium`](results/v1.0.4/RESULTS-hono-v3.md) (`m1`–`r1`, 5 runs) · [`hono-v2` `gemini-helium-low`](results/v1.0.4/RESULTS.md) (`e2`, 1 task).
- **Earlier versions:** [`v1.0.3` (`hono-v2`, `e2` / `e5`)](results/v1.0.3/RESULTS.md) · [`v1.0.1` (`hono-v2`, `e1`–`e6` across Sonnet & Carbon)](results/v1.0.1/RESULTS.md) · [`v1.0.0` (`hono` v1 pilot vs `monolithic`, `t4`)](results/v1.0.0/RESULTS.md).

## Suite & Methodology Reference

- **Mechanics & grading:** [docs/mechanics.md](docs/mechanics.md) · **Blind judging protocol:** [docs/judging.md](docs/judging.md) · **Results template:** [docs/results-template.md](docs/results-template.md)
