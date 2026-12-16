---
status: accepted
date: 2026-11-29
tags: [router]
scope:
  - src/router/**
exemplars:
  - {path: src/router/smart-router/router.ts, symbol: SmartRouter}
  - {path: src/router/reg-exp-router/router.ts, symbol: RegExpRouter}
supersedes: []
superseded-by: null
---

# Compiled routers freeze route registration after first match and honor METHOD_NAME_ALL

## Context

Compiled routers (`RegExpRouter`, `SmartRouter`) defer compiling their dispatch tables until the first `match()` call. Allowing `add()` after compilation would either silently ignore newly added routes or force expensive mid-traffic recompilation.

## Decision

Lazy-compiled routers under `src/router/**` MUST reject any `add()` call after the first `match()` by throwing `new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT)` imported from `src/router.ts`, and MUST handle `METHOD_NAME_ALL` (`'ALL'`) alongside every method in `METHODS` (including `'query'`).

## Why

- Using the shared `MESSAGE_MATCHER_IS_ALREADY_BUILT` constant ensures uniform diagnostics and tests across all compiled routers.
- Supporting `METHOD_NAME_ALL` and `METHODS` uniformly guarantees middleware registration (`app.use`) and RFC `QUERY` routes behave identically regardless of chosen router.
- Rejected: silently rebuilding matchers on late `add()` — hides route-registration-inside-handler memory leaks.

## Consequences

- Router unit tests must assert that calling `add()` after `match()` throws `MESSAGE_MATCHER_IS_ALREADY_BUILT`.

## Reuse

Import `MESSAGE_MATCHER_IS_ALREADY_BUILT`, `METHOD_NAME_ALL`, and `METHODS` from `../../router` as in `src/router/smart-router/router.ts` and `src/router/reg-exp-router/router.ts`.
