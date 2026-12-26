---
status: accepted
date: 2026-11-29
tags: [architecture, router]
scope:
  - src/hono-base.ts
exemplars:
  - {path: src/hono-base.ts, symbol: HonoBase}
supersedes: []
superseded-by: null
---

# HonoBase keeps a single-handler dispatch fast path and scopes mounted sub-app error handlers

## Context

Most production routes match a single handler with no middleware stack, while modular applications mount sub-apps via `.route()` and `.basePath()`. Always allocating a `compose()` async pipeline on single-handler routes degrades hot-path throughput, and losing a sub-app's custom `onError` handler when mounting breaks modular error formatting.

## Decision

`HonoBase.#dispatch` MUST bypass `compose()` when `matchResult[0].length === 1` so synchronous handlers return a `Response` without allocating a Promise or async closure, and MUST handle `HEAD` by dispatching `'GET'` and stripping the body via `new Response(null, ...)`. `.basePath()` MUST clone via `#clone()` sharing the parent `router` and `routes` array reference while updating `_basePath`. `.route()` MUST register sub-app handlers unwrapped when `app.errorHandler` is the default, and wrap them ONLY when a custom `errorHandler` is installed — saving and restoring `c.errorHandler` in `try/finally` and tagging the wrapper with `[COMPOSED_HANDLER]` so route inspection can unwrap it.

## Why

- Skipping `compose()` on single-handler matches avoids per-request async overhead on simple endpoints.
- Delegating `HEAD` to `GET` keeps headers identical between `GET` and `HEAD` without requiring separate route registrations.
- Restoring `c.errorHandler` in `finally` prevents a mounted sub-app's error handler from leaking back into parent middlewares after `next()`.
- Rejected: wrapping every `.route()` handler unconditionally — adds an extra async frame even when the sub-app has no custom `onError`.

## Consequences

- Any dispatch change in `src/hono-base.ts` must preserve parity between the single-handler fast path and the multi-handler `compose()` path for errors, `c.finalized`, and `notFoundHandler`.
- Sub-apps mounted via `.route()` inherit the parent router instance; mutating routes on a `.basePath()` view mutates the parent app directly.

## Reuse

Follow `#dispatch`, `#clone`, `.route()`, and `.basePath()` in `src/hono-base.ts`.
