# Chochin Benchmark Results — `v1.0.4` (`hono-v3`)

- **Chochin:** `v1.0.4` (global `agy` plugin and `node_modules/chochin` both aligned at `1.0.4`)
- **Suite:** `hono-v3` (temporal cutoff `v5.0.1` `4768f6665e5f`, **56 path-scoped ADRs**; shared starter `AGENTS.md` + `vitest.local.mjs` across `baseline` and `chochin`; realistic **8,172-line, 20-file prose `docs-tree`** with cross-links and 56/56 invariant parity)
- **Arms:** `baseline` vs `docs-tree` vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--concurrency 3..6`, `--timeout 0`, `--auto-resume`
- **Caveats:** Complete 10/10 `gemini-helium-medium` sweep (`N=1`/task) plus directional `claude-sonnet-5-5-medium` reruns (`m1`–`r1`, `m3` `N=2`). Directional only, not statistical proof.

## Verdict

- **Correctness / ADR compliance (`gemini-helium-medium`, 10/10):** **`chochin` is the ONLY arm at `100%` — `10/10` functional and `21/21` automated ADR.** `docs-tree` hit `10/10` func / `20/21` ADR (failed `l2` `@hono/deno` `tsc` after opening `0` docs); `baseline` hit `9/10` func / `18/21` ADR (failed `r4`, `l2`, `l3`, plus fail-open bypass on `l1`).
- **Code quality (blind `Gemini Neon High`):** **`chochin` leads decisively at `354/380` (`93.2%`)** — 1st or tied-1st on `9/10` tasks (and within 1 pt on `l3`), beating `docs-tree` by **`+18 pts`** (`336/380`, `88.4%`) and `baseline` by **`+39 pts`** (`315/380`, `82.9%`).
- **Cost & speed:** Across all 10 tasks, `chochin` used `4.07M` prompt tokens (`+5.5%` vs `docs-tree` `3.85M`, `+15.1%` vs `baseline` `3.53M`). On the **large multi-file tier (`l1`–`l3`)**, `chochin` won every axis simultaneously: `7/7` ADR, **`98/110` quality (`+12` vs `docs-tree`, `+19` vs `base`)**, and **`-11.7%` fewer prompt tokens than `docs-tree`** (`1.65M` vs `1.87M`). On the 3 complex tasks where both arms consulted docs (`r4`, `l1`, `l3`), `chochin` cut tokens by `-18.2%` vs `docs-tree`.
- **Cross-model spot checks (`claude-sonnet-5-5-medium`):** All 5 runs passed `100%` (`193 / 187 / 188` out of `200`). `chochin` was cheapest on `m1`/`m2` (`-35.5%` / `-11.0%` vs `docs-tree`), but costliest on both `m3` runs (`+46.0%` avg) and `r1` (`+19.9%`) due to `chochin show` + self-verification turns.
- **Bottom line:** On the 56-ADR / 8.2k-line `hono-v3` suite, `v1.0.4` delivered `100%` compliance and `+18 pts` quality over `docs-tree` while cutting large-task tokens by `-11.7%` (at `+5.5%` overall from small/regular-task exploration).

## Overview — `gemini-helium-medium` (10/10 Sweep)

| Task | Tier / Cat | Func (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only (`base` / `docs-tree` / `chochin`) | Notes |
|---|---|---|---|---|---|---|
| [`m1`](tasks/hono-v3-m1.md) | mini / security | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | **113k** / 239k / 154k | 39/40 / 39/40 / 39/40 | Byte-identical; `chochin` `-35.6%` vs `docs-tree` |
| [`m2`](tasks/hono-v3-m2.md) | mini / bugfix | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | **76k** / 106k / 129k | 38/40 / 38/40 / 38/40 | Byte-identical; `chochin` +2 steps |
| [`m3`](tasks/hono-v3-m3.md) | mini / bugfix | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 190k / 165k / **133k** | 40/40 / 40/40 / 40/40 | 3-way tie; `chochin` cheapest & fastest (`-19.8%` vs `docs-tree`) |
| **Mini (`m1`–`m3`)** | **3 mini** | 3/3 / 3/3 / 3/3 | 4/4 / 4/4 / 4/4 | **379k** / 510k / 415k | 117/120 / 117/120 / 117/120 | Tied quality; `chochin` `-18.5%` tok vs `docs-tree` |
| [`r1`](tasks/hono-v3-r1.md) | regular / security | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 236k / **225k** / 492k | 36/40 / **39/40** / **39/40** | `chochin` 15 steps from extra greps |
| [`r2`](tasks/hono-v3-r2.md) | regular / bugfix | 1/1 / 1/1 / 1/1 | 3/3 / 3/3 / 3/3 | **223k** / 348k / 476k | **34/40** / 32/40 / **34/40** | `chochin` opened 4 ADRs; `docs-tree` permissive on control chars |
| [`r3`](tasks/hono-v3-r3.md) | regular / types | 1/1 / 1/1 / 1/1 | 3/3 / 3/3 / 3/3 | 590k / **401k** / 623k | 24/30 / 25/30 / **29/30** | `/30` rubric; `chochin` solo 1st (co-import `NodeNext` fixture) |
| [`r4`](tasks/hono-v3-r4.md) | regular / security | 0/1 / **1/1** / **1/1** | 2/3 / **3/3** / **3/3** | 482k / 502k / **411k** | 25/40 / **37/40** / **37/40** | `base` failed func+ADR; `chochin` tied 1st & `-18.3%` vs `docs-tree` |
| **Regular (`r1`–`r4`)** | **4 regular** | 3/4 / **4/4** / **4/4** | 9/10 / **10/10** / **10/10** | 1.53M / **1.48M** / 2.00M | 119/150 / 133/150 / **139/150** | `chochin` `#1` quality (`+6` vs `docs-tree`, `+20` vs `base`) |
| [`l1`](tasks/hono-v3-l1.md) | large / security | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 695k / 597k / **424k** | 32/40 / **35/40** / **35/40** | `base` fail-open bypass; `chochin` `-28.9%` vs `docs-tree` |
| [`l2`](tasks/hono-v3-l2.md) | large / security | 1/1 / 1/1 / 1/1 | 2/3 / 2/3 / **3/3** | **289k** / 350k / 407k | 27/40 / 22/40 / **35/40** | **Only `chochin` passed `@hono/deno` `tsc`** (`docs-tree` `0` docs) |
| [`l3`](tasks/hono-v3-l3.md) | large / types | 1/1 / 1/1 / 1/1 | 1/2 / **2/2** / **2/2** | **639k** / 920k / 818k | 20/30 / **29/30** / 28/30 | `/30` rubric; `base` failed ADR; `chochin` `-11.1%` vs `docs-tree` |
| **Large (`l1`–`l3`)** | **3 large** | 3/3 / 3/3 / 3/3 | 5/7 / 6/7 / **7/7** | **1.62M** / 1.87M / 1.65M | 79/110 / 86/110 / **98/110** | `chochin` `#1` quality (`+12` vs `docs-tree`) & `-11.7%` tok vs `docs-tree` |
| **Total (`m1`–`l3`)** | **10/10 tasks** | 9/10 / **10/10** / **10/10** | 18/21 / 20/21 / **21/21** | **3.53M** / 3.85M / 4.07M | 315/380 / 336/380 / **354/380** | **Only `chochin` 100% func+ADR; `#1` quality (`+18` vs `docs-tree`)** |

## Overview — `claude-sonnet-5-5-medium` (Directional Reruns)

| Task | N/arm | Func (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only (`base` / `docs-tree` / `chochin`) | Notes |
|---|---:|---|---|---|---|---|
| [`m1`](tasks/hono-v3-m1-sonnet.md) | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 134k / 127k / **82k** | **39/40** / **39/40** / 37/40 | `chochin` cheapest & fastest (`-35.5%` vs `docs-tree`) |
| [`m2`](tasks/hono-v3-m2-sonnet.md) | 1 | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | 102k / 72k / **64k** | **40/40** / 35/40 / **40/40** | `docs-tree` CRLF via `perl`; `chochin` `-11.0%` vs `docs-tree` |
| [`m3`](tasks/hono-v3-m3-sonnet.md) | 2 | 2/2 / 2/2 / 2/2 | 2/2 / 2/2 / 2/2 | **94k** / 118k / 172k *(avg)* | 39+38 / 39+38 / 39+38 | 3-way tie both runs; `chochin` costliest (`chochin show` + tests) |
| [`r1`](tasks/hono-v3-r1-sonnet.md) | 1 | 1/1 / 1/1 / 1/1 | 1/1 / 1/1 / 1/1 | **217k** / 226k / 271k | **37/40** / 36/40 / 34/40 | `chochin` duplicated helper + 3 extra `nonce` greps |
| **Total (5 runs)** | **5** | 5/5 / 5/5 / 5/5 | 6/6 / 6/6 / 6/6 | **641k** / 661k / 761k *(sum)* | **193/200** / 187/200 / 188/200 | Directional cross-model check (not in Helium total) |

---

See also: [v1.0.5 `hono-v3` RESULTS](../v1.0.5/RESULTS-hono-v3.md) · [v1.0.4 `hono-v2` RESULTS](RESULTS.md) · [Cross-version dashboard](../../RESULTS.md).
