# Chochin Benchmark Results — `v1.0.1` (`hono-v2`)

- **Chochin:** `v1.0.1`
- **Suite:** `hono-v2` (temporal cutoff `v5.0.1` `4768f6665e5f`, 30 ADRs: 29 accepted / 1 superseded)
- **Arms:** `baseline` vs `docs-tree` *(root `AGENTS.md` `422 B` → `docs/architecture.md` → 8 slices in `docs/arch/`, `52.7 KB`, 100% content parity)* vs `chochin`
- **Execution:** `agy`, `--plugin-source global`, `--concurrency 3`, `--timeout 0`
- **Caveats:** Small sample sizes (`N=4` on `e1`, `N=3` on `e2`, `N=1` on `e3`/`e4`/`e6`) — directional only. All 3 `e6` arms hit a weekly quota pause (`resumes=1`, Dec 17 → Dec 23) with unequal pre-pause progress, invalidating `e6` token comparison.

## Verdict

- **Correctness / ADR compliance:** `chochin` was the **only** arm to pass every run (`10/10` functional, `20/20` auto ADR); `docs-tree` passed `9/10` (`19/20` auto ADR); `baseline` passed `7/10` (`19/20` auto ADR, plus a manual middleware-isolation violation on `e3`).
- **Code quality:** Blind judge not recorded. Manual audits favored `chochin` on `e2` (shared helper `3/3` vs `docs-tree` `0/3`), `e3` (tied `docs-tree` `5/5` vs `baseline` `4/5`), and `e4` (checks duplicate `charset` params); `baseline` had the strongest stepwise symlink guard on `e6`.
- **Cost & speed:** On uninterrupted Carbon tasks (`e3`, `e4`), `chochin` cut prompt tokens by `-20.1%` to `-36.9%` vs `docs-tree` and `-18.7%` to `-46.6%` vs `baseline`. On Sonnet-low tasks (`e1`, `e2`), `chochin` beat `docs-tree` by `-27.9%` on `e1` (`143k` vs `199k`) and ran costlier on `e2` (`139k` vs `92k`), while `baseline` was cheapest (`84k` / `115k`) at lower pass rates.
- **Bottom line:** Strongest signal on `v1.0.1` is consistency + large-task efficiency — `chochin` avoided every `baseline`/`docs-tree` failure mode across 10 runs and delivered the biggest prompt-token savings on multi-minute Carbon tasks (`e3`, `e4`).

## Overview

### Sonnet-Low Tasks (`claude-sonnet-5-5-low`)

| Task | N/arm | Functional (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Avg Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only | Notes |
|---|---:|---|---|---|---|---|
| [`e1`](tasks/e1.md) — Reject `:__proto__` (`#5746`) | 4 | 2/4 / **4/4** / **4/4** | 7/8 / **8/8** / **8/8** | **84k** / 199k / 143k | *(not recorded)* | `docs-tree` skewed by Run 1 (`405k`); `base` broke `SmartRouter` |
| [`e2`](tasks/e2.md) — Reject regex backrefs/groups (`#5745`) | 3 | 2/3 / 2/3 / **3/3** | 6/6 / 5/6 / **6/6** | 115k / **92k** / 139k | *(not recorded)* | Only `chochin` passed 3/3 & shared helper 3/3 |
| **Subtotal (`e1`–`e2`, 7 runs)** | **7** | 4/7 / 6/7 / **7/7** | 13/14 / 13/14 / **14/14** | **681k** / 1.07M / 991k *(sum)* | *(not recorded)* | `chochin` `-7.4%` cumulative tok vs `docs-tree` |

### Carbon-Low Tasks (`gemini-4-carbon-low`)

| Task | N/arm | Functional (`base` / `docs-tree` / `chochin`) | Auto ADR (`base` / `docs-tree` / `chochin`) | Prompt Tok (`base` / `docs-tree` / `chochin`) | Judge Prod-Only | Notes |
|---|---:|---|---|---|---|---|
| [`e3`](tasks/e3.md) — `jwtPayload` for `hono/jwk` (`#5747`) | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 5.54M / 4.69M / **2.96M** | *(not recorded)* | Manual audit `4/5` / `5/5` / `5/5`; `-36.9%` vs `docs-tree` |
| [`e4`](tasks/e4.md) — Lambda non-UTF-8 base64 (`#5749`) | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 4.60M / 4.68M / **3.74M** | *(not recorded)* | `chochin` best duplicate-`charset` scanner; `-20.1%` vs `docs-tree` |
| [`e6`](tasks/e6.md) — SSG symlink containment (`#5757`) | 1 | 1/1 / 1/1 / 1/1 | 2/2 / 2/2 / 2/2 | 6.69M / **3.94M** / 5.55M | *(not recorded)* | `resumes=1` (asymmetric quota pause); `base` safest guard |
| **Subtotal (`e3`, `e4`, `e6`)** | **3** | 3/3 / 3/3 / 3/3 | 6/6 / 6/6 / 6/6 | 16.82M / 13.31M / **12.25M** | *(not recorded)* | `e6` confounded by asymmetric resume |

## Pending Tasks

- `e5` — Validate `rewriteRequestPath` in `serve-static` (`#5756`) *(first run completed on `v1.0.3`)*

---

See also: [v1.0.0 RESULTS.md](../v1.0.0/RESULTS.md) · [v1.0.3 RESULTS.md](../v1.0.3/RESULTS.md) · [Cross-version dashboard](../../RESULTS.md).
