---
status: accepted
date: 2026-12-10
tags: [router, security]
scope:
  - src/router/**
  - src/utils/url.ts
exemplars:
  - {path: src/router/pattern-router/router.ts, symbol: PatternRouter}
  - {path: src/router/linear-router/router.ts, symbol: LinearRouter}
  - {path: src/router/reg-exp-router/node.ts, symbol: Node}
supersedes: []
superseded-by: null
---

# Routers validate route patterns uniformly, pass path to UnsupportedPathError, and keep checks compact

## Context

Hono ships four router implementations (`RegExpRouter`, `PatternRouter`, `LinearRouter`, `TrieRouter`) coordinated by `SmartRouter`. When a router encounters an unsupported or unsafe route pattern (such as invalid regex anchors, invalid parameter syntax, or unsupported wildcards), inconsistent validation across routers causes silent mismatches, runtime `SyntaxError`s, or broken `SmartRouter` fallback diagnostics.

## Decision

Router implementations under `src/router/**` MUST: (1) throw `new UnsupportedPathError(path)` (always passing the offending route `path`, never an empty argument) whenever rejecting a route pattern, (2) keep pattern-validation rules synchronized across all affected routers (`RegExpRouter`, `PatternRouter`, `LinearRouter`, `TrieRouter`) rather than patching only one router, (3) keep validation logic compact and linear-time (no catastrophic-backtracking regexes on route strings, respecting bundle-size budgets), and (4) place shared router validation helpers in `src/router/utils.ts` and shared cross-router tests in `src/router/common.case.test.ts`.

## Why

- Passing `path` to `UnsupportedPathError(path)` makes unsupported route diagnostics actionable instead of throwing bare unnamed errors.
- Synchronizing validation across `RegExpRouter`, `PatternRouter`, `LinearRouter`, and `TrieRouter` prevents fallback routers from silently accepting or mis-parsing patterns rejected by the primary router.
- Rejected: throwing generic `Error` or bare `new UnsupportedPathError()` — breaks `SmartRouter` fallback detection and omits the failing route.

## Consequences

- Any new route-syntax or parameter-name rejection must be checked across every router implementation (and `SmartRouter` / `Hono` integration tests) and keep bundle size minimal.

## Reuse

Follow `throw new UnsupportedPathError(path)` in `src/router/linear-router/router.ts` and `src/router/pattern-router/router.ts`, and `throw PATH_ERROR` in `src/router/reg-exp-router/node.ts`.
