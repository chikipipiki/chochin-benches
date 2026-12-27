# Chochin Benchmark Results

Executive rollup across Chochin release versions. Each sweep links to its per-version summary and merged per-task pages (metrics, trace audits, and full unblinded blind-judge verdicts). Raw artifacts (`raw/*.{diff,jsonl}` and report `.json`/`.md` pairs) remain untouched under `results/v<version>/`.

## Latest Verdict — `1.0.5#2` (`locked broad-on-read: all`, `hono-v3`)

*10/10 complete (`m1`–`l3`, `l1` rerun once) · `agy` / `gemini-helium-medium` · `N=1`/task · [Full `1.0.5#2` Summary](results/v1.0.5/RESULTS-hono-v3-2.md)*

- **Only arm at 100% functional (`10/10`) and 100% automated ADR (`21/21`):** `baseline` finished `9/10` func & `20/21` ADR (failed `r4`); `docs-tree` finished `10/10` func & `19/21` ADR (failed `r3` declaration-emit fixture and `l2` `deno.d.ts` `TS2339`). Across all three `hono-v3` sweeps (`v1.0.4`, `1.0.5#1`, `1.0.5#2`), `chochin` is `30/30` func and `63/63` ADR.
- **#1 blind production code quality (`348/380`, `91.6%`):** Leads `docs-tree` by **`+13 pts`** (`335/380`) and `baseline` by **`+26 pts`** (`322/380`), finishing `#1` on both the Regular (`139/150`) and Large (`93/110`) tiers.
- **Zero edit pauses, zero ADRs opened, `-8.2%` cheaper than `docs-tree` & cheaper than `baseline` on Large:** Locking `broad-on-read: all` drove **`0` edit pauses, `0` ADR file opens, and `0` CLI calls across all 10 tasks** (down from `12` edit pauses in `1.0.5#1`), bringing cumulative prompt tokens to **`4.06M`** — **`-8.2%` vs `docs-tree` (`4.42M`)**, only **`+3.5%` vs `baseline` (`3.92M`)**, and **cheapest of all three arms on Large `l1`–`l3` (`1.84M` vs `2.02M` `baseline` `-9.0%` and `2.04M` `docs-tree` `-10.0%`)**.

## Arms

- **`baseline`** — clean pinned repo (`hono-v3`: minimal starter `AGENTS.md` with repo layout + test command, zero architectural rules; `hono-v2`: no `AGENTS.md`).
- **`docs-tree`** — pull-based hierarchical docs (`hono-v3`: realistic 8,172-line, 20-file prose handbook with cross-links and 56/56 invariant parity; `hono-v2`: compact 8-slice ADR tree).
- **`chochin`** — identical ADRs delivered just-in-time by path scope via Chochin hooks (`CHOCHIN_STATE_DIR` isolated per run).

## Complete Suite Sweeps

> **Caveats:** Sweeps are `N=1` per task (directional, not statistical proof). `hono-v3` (`10` tasks, `56` ADRs) and `hono-v2` (`6` tasks, `30` ADRs) are not directly apples-to-apples. `Prompt Tok` = cumulative cache-agnostic `processedPromptTokens` (`input + cache_read`) across the row's tasks (`base / docs-tree / chochin`).

| Chochin | Suite | Model | Tasks | Func (`base / docs-tree / chochin`) | ADR (`base / docs-tree / chochin`) | Blind Quality (`base / docs-tree / chochin`) | Prompt Tok (`base / docs-tree / chochin`) | Notes & Link |
|---|---|---|---|---|---|---|---|---|
| **`1.0.5#2` (`broad-on-read: all`)** | `hono-v3` | `gemini-helium-medium` | `m1`–`l3` (`10/10`) | 9/10 / **10/10** / **10/10** | 20/21 / 19/21 / **21/21** | 322 / 335 / **348** (`/380`) | **3.92M** / 4.42M / 4.06M | Locked default (`l1` rerun); **`0` pauses, `0` ADRs, `0` CLI**; `-8.2%` vs `docs-tree`, `+3.5%` vs `base` (`-9.0%` on `l1`–`l3`). [Summary](results/v1.0.5/RESULTS-hono-v3-2.md) |
| `1.0.5#1` (`broad-on-read: skip`) | `hono-v3` | `gemini-helium-medium` | `m1`–`l3` (`10/10`) | 9/10 / **10/10** / **10/10** | 19/21 / 19/21 / **21/21** | 326 / 325 / **354** (`/380`) | **3.86M** / 4.64M / 4.40M | Full `## Decision` inline (`skip` caused 12 edit pauses = 73% of gap vs `base`); `0` ADRs opened; `-5.2%` vs `docs-tree` (`-24.0%` on `l1`–`l3`). [Summary](results/v1.0.5/RESULTS-hono-v3.md) |
| `v1.0.4` | `hono-v3` | `gemini-helium-medium` | `m1`–`l3` (`10/10`) | 9/10 / **10/10** / **10/10** | 18/21 / 20/21 / **21/21** | 315 / 336 / **354** (`/380`) | **3.53M** / 3.85M / 4.07M | Only `chochin` 100% func+ADR; large tier (`l1`–`l3`) `98/110` & `-11.7%` vs `docs-tree`. [Summary](results/v1.0.4/RESULTS-hono-v3.md) |
| `v1.0.4` | `hono-v2` | `gemini-helium-medium` | `e1`–`e6` (`6/6`) | 5/6 / 5/6 / 5/6 | 11/11 / 11/11 / 11/11 | 175 / 184 / **195** (`/230`) | 3.91M / **3.40M** / 4.19M | `#1` blind quality (`docs-tree` infinite-loop DoS on `e4`, `base` isolation fail on `e3`). [Summary](results/v1.0.4/RESULTS.md) |

## Partial & Historical Runs

Earlier single-task calibrations, cross-model spot checks, and exploratory probes (kept out of the main sweep comparison above):

- **`v1.0.5` probes:** [Probe 1 — First-sentence briefings](results/v1.0.5/probes/probe-1-first-sentence.md) (`r1`, `r3`, `l2` — surfaced sentence-1 truncation hiding `deno.d.ts` on `l2`).
- **`v1.0.4` partial runs:** [`hono-v3` `claude-sonnet-5-5-medium`](results/v1.0.4/RESULTS-hono-v3.md) (`m1`–`r1`, 5 runs) · [`hono-v2` `gemini-helium-low`](results/v1.0.4/RESULTS.md) (`e2`, 1 task).
- **Earlier versions:** [`v1.0.3` (`hono-v2`, `e2` / `e5`)](results/v1.0.3/RESULTS.md) · [`v1.0.1` (`hono-v2`, `e1`–`e6` across Sonnet & Carbon)](results/v1.0.1/RESULTS.md) · [`v1.0.0` (`hono` v1 pilot vs `monolithic`, `t4`)](results/v1.0.0/RESULTS.md).

## Suite & Methodology Reference

- **Mechanics & grading:** [docs/mechanics.md](docs/mechanics.md) · **Blind judging protocol:** [docs/judging.md](docs/judging.md) · **Results template:** [docs/results-template.md](docs/results-template.md)
