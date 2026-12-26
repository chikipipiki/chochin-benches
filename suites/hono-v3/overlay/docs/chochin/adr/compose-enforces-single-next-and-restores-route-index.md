---
status: accepted
date: 2026-11-29
tags: [architecture, middleware]
scope:
  - src/compose.ts
exemplars:
  - {path: src/compose.ts, symbol: compose}
  - {path: src/compose.ts, symbol: toError}
supersedes: []
superseded-by: null
---

# Middleware composition enforces single next() invocation and restores routeIndex on unwind

## Context

Hono executes matched middlewares and route handlers in onion order through `compose()`. If a middleware invokes `next()` twice, downstream handlers run twice against a mutated `Context`. If a nested layer changes `context.req.routeIndex` without restoration, outer middlewares reading `c.req.param()` after `await next()` observe the wrong route's parameters.

## Decision

`compose()` in `src/compose.ts` MUST reject duplicate `next()` calls at the same depth (`if (i <= index) throw new Error('next() called multiple times')`), MUST save `context.req.routeIndex` before `dispatch(i + 1)` and restore it in `.finally()`, MUST normalize any thrown non-`Error` value through `toError()` (preserving the original thrown value in `{ cause }`), and MUST assign a returned `res` to `context.res` ONLY when `context.finalized === false || isError`.

## Why

- Tracking a monotonically increasing `index` stops accidental double-execution bugs in user middlewares immediately.
- Restoring `routeIndex` in `finally` guarantees outer middlewares see their own matched route metadata even when an inner handler throws.
- Allowing `isError` to replace an already-finalized `context.res` lets `onError` override partial responses, while `!context.finalized` prevents outer middlewares from clobbering inner handler responses.
- Rejected: letting raw non-`Error` throws reach `onError` — breaks `err.message` and `'getResponse' in err` checks across error handlers.

## Consequences

- Error handlers always receive an `Error` instance with `cause` set when a non-`Error` was thrown.
- Middlewares that intentionally replace `c.res` after `await next()` must assign `c.res = ...` directly rather than returning a value.

## Reuse

Use `compose` and `toError` from `src/compose.ts` whenever chaining handlers with Hono error and `notFound` semantics.
