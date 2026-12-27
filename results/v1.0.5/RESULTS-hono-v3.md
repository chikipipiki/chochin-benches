# Chochin Benchmark Results — `1.0.5#1` (`broad-on-read: skip`, `hono-v3`)

- **Chochin:** `1.0.5#1` (local full-decision build synced to `~/.gemini/config/plugins/chochin` and `node_modules/chochin`: drops duplicate ADR path on briefing lines, `briefing.broad-files: 30`, `briefing.broad-on-read: skip`, full `## Decision` inline up to `1,200` chars, generic phrasing; superseded by [`1.0.5#2` (locked `broad-on-read: all`)](RESULTS-hono-v3-2.md))
- **Suite:** `hono-v3` (temporal cutoff `v5.0.1` `4768f6665e5f`, **56 path-scoped ADRs**; shared starter `AGENTS.md` + `vitest.local.mjs` across `baseline` and `chochin`; realistic **8,172-line, 20-file prose `docs-tree`** with cross-links and 56/56 invariant parity)
- **Arms:** `baseline` vs `docs-tree` vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--model gemini-helium-medium`, `--concurrency 6`, `--timeout 0`, `--auto-resume`
- **Caveats:** Full **10/10** sweep (`N=1`/task, `resumes=0`, directional). All worktrees are pinned strictly at each PR's `baseCommit` (zero post-PR leakage); pre-PR `git log` inspection occurred on `r2` (`base` `1`), `r3` (`base` `2`, `docs-tree` `1`), and `l3` (`base` `4`, `docs-tree` `2`, `chochin` `2`).

## Verdict

- **Correctness / ADR compliance (10/10):** **`chochin` is the ONLY arm at `100%` functional (`10/10`) and `100%` automated ADR (`21/21`).** `baseline` finished `9/10` func & `19/21` ADR (failed `r3` ADR, `r4` func+ADR); `docs-tree` finished `10/10` func & `19/21` ADR (failed `r3` and `l3` ADR).
- **Code quality (blind `Gemini Neon High`):** **`chochin` leads solo 1st at `354/380` (`93.2%`)** — **`+29 pts` (`+7.6pp`) over `docs-tree` (`325/380`)** and **`+28 pts` (`+7.4pp`) over `baseline` (`326/380`)**, winning solo 1st on **6 of 10 tasks** (`m2`, `r2`, `r3`, `r4`, `l2`, `l3`) and tying 1st on `m1` and `m3`.
- **Cost & token-sink decomposition:** Across all 10 tasks, **`chochin` beat `docs-tree` by `-5.2%` prompt tokens** (`4.40M` vs `4.64M`; **`-24.0%` on large tasks `l1`–`l3`**) and opened **`0` ADR files** across all 10 tasks (`3` CLI calls total). Of the `+541k` (`+14.0%`) gap above `baseline` (`3.86M`), **`~393k` (`73%`) came from `12` `PreToolUse` edit-pause denials** triggered by `broad-on-read: skip`, while briefing payloads added only `+113k` (`+2.9%` of `baseline`) and `chochin` averaged fewer tokens per turn than `docs-tree` on `9/10` tasks.
- **Bottom line:** Full `## Decision` inline briefings achieved `10/10` func, `21/21` ADR, `354/380` quality, `-5.2%` prompt tokens vs `docs-tree`, and `0` ADR files opened — while token decomposition points directly to `broad-on-read: all` to remove the remaining edit-pause overhead (validated in Probe 2 below).

## Overview (`gemini-helium-medium`, 10/10 Full-Decision Sweep)

| Task | Tier / Cat | Func (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only (`base` / `docs-tree` / `chochin`) | Key Finding |
|---|---|---|---|---|---|---|
| [`m1`](tasks/m1.md) | mini / security | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | **112k** / 195k / 158k | 38/40 / 38/40 / 38/40 | Byte-identical; `chochin` `-18.6%` vs `docs-tree`, `0` ADRs |
| [`m2`](tasks/m2.md) | mini / bugfix | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | **75k** / 86k / 132k | 39/40 / 39/40 / **40/40** | `chochin` solo 1st (updated comment), +2 steps from pause |
| [`m3`](tasks/m3.md) | mini / bugfix | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 112k / **111k** / 242k | 40/40 / 40/40 / 40/40 | 3-way tie; `chochin` 11 steps (`rg` fallback + pause + test retry) |
| **Mini (`m1`–`m3`)** | **3 mini** | 3/3 / 3/3 / 3/3 | 4/4 / 4/4 / 4/4 | **300k** / 392k / 532k | 117/120 / 117/120 / **118/120** | All upstream-grade; edit pauses penalized 4–6 turn mini tasks |
| [`r1`](tasks/r1.md) | regular / security | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 406k / 319k / **292k** | **40/40** / 39/40 / 38/40 | `chochin` cheapest & fastest (`-8.4%` vs `docs-tree`, `-40.5%` vs `v1.0.4`) |
| [`r2`](tasks/r2.md) | regular / bugfix | 1/1 / 1/1 / 1/1 | 3/3 / 3/3 / 3/3 | **316k** / 324k / 377k | 30/40 / 33/40 / **36/40** | `chochin` solo 1st (fixed 3 media-type regex bugs; `-20.7%` vs `v1.0.4`) |
| [`r3`](tasks/r3.md) | regular / types | 1/1 / 1/1 / 1/1 | 2/3 / 2/3 / **3/3** | **457k** / 491k / 611k | 21/30 / 24/30 / **28/30** | `/30` rubric; **only `chochin` passed 3/3 ADR** (`0` ADRs opened) |
| [`r4`](tasks/r4.md) | regular / security | 0/1 / **1/1** / **1/1** | 2/3 / **3/3** / **3/3** | 379k / **369k** / 500k | 24/40 / 37/40 / **38/40** | `base` failed func+ADR (`inCharClass`); `chochin` solo 1st |
| **Regular (`r1`–`r4`)** | **4 regular** | 3/4 / **4/4** / **4/4** | 8/10 / 9/10 / **10/10** | 1.56M / **1.50M** / 1.78M | 115/150 / 133/150 / **140/150** | **Only `chochin` 10/10 ADR & `#1` quality (`+7` vs `docs-tree`, `+25` vs `base`)** |
| [`l1`](tasks/l1.md) | large / security | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 729k / **578k** / 656k | **37/40** / 25/40 / 35/40 | `docs-tree` `:__proto__` bypass + `O(N²)` regex; `chochin` `-9.9%` vs `base` |
| [`l2`](tasks/l2.md) | large / security | 1/1 / 1/1 / 1/1 | 3/3 / 3/3 / 3/3 | **452k** / 1.34M / 828k | 31/40 / 31/40 / **32/40** | `chochin` solo 1st (`0` ADRs, fixed `deno.d.ts`, `-38.4%` vs `docs-tree`) |
| [`l3`](tasks/l3.md) | large / types | 1/1 / 1/1 / 1/1 | 2/2 / 1/2 / **2/2** | 822k / 825k / **605k** | 26/30 / 19/30 / **29/30** | `/30` rubric; `chochin` solo 1st & cheapest (`-26.7%` vs `docs-tree`) |
| **Large (`l1`–`l3`)** | **3 large** | 3/3 / 3/3 / 3/3 | 7/7 / 6/7 / **7/7** | **2.00M** / 2.75M / 2.09M | 94/110 / 75/110 / **96/110** | **`chochin` `#1` quality (`+21` vs `docs-tree`) & `-24.0%` tok vs `docs-tree`** |
| **Total (`m1`–`l3`)** | **10/10 tasks** | 9/10 / 10/10 / **10/10** | 19/21 / 19/21 / **21/21** | **3.86M** / 4.64M / 4.40M | 326/380 / 325/380 / **354/380** | **Only `chochin` 100% func+ADR, `#1` quality (`+29` vs `docs-tree`), `-5.2%` tok vs `docs-tree`** |

## Exploratory Probes

- **[Probe 1 — First-sentence briefings](probes/probe-1-first-sentence.md)** (`r1`, `r3`, `l2`): Confirmed `broad-on-read: skip` cut `r1` by `-39.9%`, but exposed sentence-1 truncation hiding `deno.d.ts` on `l2` (`TS2339`, `26/40`) — motivating full `## Decision` inline briefings above.
- **[`1.0.5#2` (locked `broad-on-read: all`)](RESULTS-hono-v3-2.md)** (full 10/10 sweep): Eliminated every edit pause (`0` pauses, `0` ADRs opened, `0` CLI calls across all 10 tasks), keeping `10/10` func, `21/21` ADR, and `#1` blind quality (`348/380`) while cutting prompt tokens to `4.06M` (`-8.2%` vs `docs-tree`, `+3.5%` vs `baseline`, and `-9.0%` vs `baseline` on `l1`–`l3`).

---

See also: [v1.0.4 `hono-v3` RESULTS](../v1.0.4/RESULTS-hono-v3.md) · [Cross-version dashboard](../../RESULTS.md).
