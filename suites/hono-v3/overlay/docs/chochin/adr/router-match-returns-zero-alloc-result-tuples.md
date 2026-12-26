---
status: accepted
date: 2026-11-29
tags: [router]
scope:
  - src/router/**
exemplars:
  - {path: src/router.ts, symbol: Result}
  - {path: src/router/trie-router/router.ts, symbol: TrieRouter}
supersedes: []
superseded-by: null
---

# Router match() returns canonical zero-alloc Result<T> tuples on the hot path

## Context

`router.match(method, path)` executes on every incoming HTTP request. Allocating intermediate maps, `Object.fromEntries(...)` objects, or fresh RegExp instances per request dominates CPU time on microbenchmarks and edge isolates.

## Decision

Router `match()` implementations under `src/router/**` MUST return the canonical `Result<T>` tuple shape from `src/router.ts` (`[[handler, paramIndexMap][], paramStash]` or `[[handler, params][]]`), reuse a shared empty-result constant on miss, and compile regular expressions or trie nodes ahead of request matching rather than inside `match()`.

## Why

- Sharing prebuilt `ParamIndexMap` + `ParamStash` avoids allocating a fresh parameter object per matched middleware when routes share parameters.
- Keeping `match()` free of dynamic `new RegExp(...)` compilation preserves predictable sub-microsecond dispatch latency.
- Rejected: normalizing all routers to return `{ handlers, params }` wrapper objects — adds extra heap allocations on every request.

## Consequences

- `src/hono-base.ts` consumes both `Result<T>` tuple forms directly; any new router must match one of the two tuple shapes verbatim.

## Reuse

Return `Result<T>` from `../../router` and follow the `TrieRouter` / `RegExpRouter` tuple conventions in `src/router/trie-router/router.ts`.
