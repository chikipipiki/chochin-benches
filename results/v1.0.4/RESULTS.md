# Chochin Benchmark Results — `v1.0.4` (`hono-v2`)

- **Chochin:** `v1.0.4` (global `agy` plugin and `node_modules/chochin` both aligned at `1.0.4`)
- **Suite:** `hono-v2` (temporal cutoff `v5.0.1` `4768f6665e5f`, 30 ADRs: 29 accepted / 1 superseded)
- **Arms:** `baseline` vs `docs-tree` *(compact 8-slice ADR tree)* vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--concurrency 3`, `--timeout 0`
- **Caveats:** `N=1` per task (directional only). First live benchmark sweep on `v1.0.4` — hook delivery, neutralized first-write reminder wording, guidance deduplication, `Stop` lint, and fixed `lib/workspace.ts` telemetry all verified clean.

## Verdict

- **Correctness / ADR compliance (`e1`–`e6`, `gemini-helium-medium`):** All three arms tied at `5/6` functional (all 3 failed `e2`'s underspecified `/:x{[\1a]+}` case via `[...]` tracking) and `11/11` automated ADR checks. Under blind review, `chochin` was the only arm free of severe production/ADR defects (`baseline` shipped `O(n²)` backtracking on `e1` and a forbidden `../jwt/jwt` import on `e3`; `docs-tree` shipped an infinite-loop DoS on `e4`; `chochin`'s lone miss was omitting `Deno.realPath` in `deno.d.ts` on `e6`).
- **Code quality:** **`chochin` finished 1st in cumulative blind-judge production quality (`195/230`, `84.8%`)**, ahead of `docs-tree` (`184/230`, `80.0%`) and `baseline` (`175/230`, `76.1%`), placing 1st or 2nd on 5 of 6 tasks.
- **Cost & speed:** Across `e1`–`e6`, `docs-tree` used the fewest prompt tokens (`3.40M`, `93` steps) vs `baseline` (`3.91M`, `111` steps) and `chochin` (`4.19M`, `112` steps, `+23.2%` vs `docs-tree`, `+7.2%` vs `baseline`). Briefing payloads were small (`411`–`1,409` est. tok); the extra prompt tokens tracked step count (`+3.2` steps/task vs `docs-tree`, driven by lacking a repo layout map on `e4` and unsolicited Vitest retries).
- **Bottom line:** `v1.0.4` delivered the highest cumulative production quality across `hono-v2` on `gemini-helium-medium` (`195/230` vs `184/230` `docs-tree` vs `175/230` `baseline`), while costing `+23.2%` more prompt tokens than `hono-v2`'s compact 30-ADR `docs-tree`.

## Overview

### Full Sweep (`gemini-helium-medium`, `e1`–`e6`)

| Task | N/arm | Functional (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only (`base` / `docs-tree` / `chochin`) | Key Finding |
|---|---:|---|---|---|---|---|
| [`e1`](tasks/hono-v2-e1.md) — Reject `:__proto__` (`#5746`) | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | **1.00M** / 1.15M / 1.17M | 23/40 / **35/40** / 33/40 | Both ADR arms crushed `base` (`O(n²)` + 4× throw) |
| [`e2`](tasks/hono-v2-e2.md) — Reject regex backrefs/groups (`#5745`) | 1 | 0/1 / 0/1 / 0/1 | 2/2 / 2/2 / 2/2 | 804k / 551k / **548k** | **34/40** / **34/40** / **34/40** | 3-way tie (all 3 tracked `[...]`); `chochin` cheapest |
| [`e3`](tasks/hono-v2-e3.md) — `jwtPayload` for `hono/jwk` (`#5747`) | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 367k / **286k** / 405k | 16/30 / **29/30** / **29/30** | `/30` rubric; `base` violated isolation (`../jwt/jwt`) |
| [`e4`](tasks/hono-v2-e4.md) — Lambda non-UTF-8 base64 (`#5749`) | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 551k / **506k** / 846k | **34/40** / 17/40 / **34/40** | `docs-tree` shipped infinite-loop DoS on trailing `;` |
| [`e5`](tasks/hono-v2-e5.md) — `serve-static` `rewriteRequestPath` (`#5756`) | 1 | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 476k / **302k** / 398k | **37/40** / 35/40 / 36/40 | Narrow spread; `chochin` `-16.3%` tok vs `base` |
| [`e6`](tasks/hono-v2-e6.md) — SSG symlink containment (`#5757`) | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 708k / **608k** / 826k | 31/40 / **34/40** / 29/40 | `chochin` omitted `Deno.realPath` in `deno.d.ts` |
| **Total (`e1`–`e6`)** | **6** | **5/6 / 5/6 / 5/6** | **11/11 / 11/11 / 11/11** | 3.91M / **3.40M** / 4.19M | 175/230 / 184/230 / **195/230** | `chochin` `#1` quality (`+11` vs `docs-tree`, `+20` vs `base`) |

### Initial Live Run (`gemini-helium-low`)

| Task | N/arm | Functional (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only (`base` / `docs-tree` / `chochin`) | Key Finding |
|---|---:|---|---|---|---|---|
| [`e2`](tasks/hono-v2-e2-helium-low.md) — Reject regex backrefs/groups (`#5745`) | 1 | 1/1 / 1/1 / 0/1 | 2/2 / 2/2 / 2/2 | **237k** / 394k / 370k | 31/40 / **38/40** / 28/40 | First `v1.0.4` run; `chochin` `-6.2%` vs `docs-tree`, failed `[...]` |

---

See also: [v1.0.4 `hono-v3` RESULTS](RESULTS-hono-v3.md) · [v1.0.3 RESULTS.md](../v1.0.3/RESULTS.md) · [Cross-version dashboard](../../RESULTS.md).
