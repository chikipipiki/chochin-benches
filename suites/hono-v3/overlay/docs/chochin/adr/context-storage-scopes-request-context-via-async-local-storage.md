---
status: accepted
date: 2026-11-29
tags: [middleware, architecture]
scope:
  - src/middleware/context-storage/**
exemplars:
  - {path: src/middleware/context-storage/index.ts, symbol: contextStorage}
  - {path: src/middleware/context-storage/index.ts, symbol: getContext}
  - {path: src/middleware/context-storage/index.ts, symbol: tryGetContext}
supersedes: []
superseded-by: null
---

# Context-storage middleware isolates AsyncLocalStorage as the sole node:async_hooks boundary in src/

## Context

Deeply nested domain services and loggers occasionally need access to the active request `Context` without threading `c` through every function signature. Web Standards offer no ambient async-context primitive yet, so `AsyncLocalStorage` from `node:async_hooks` is required on runtimes that support Node compatibility (`nodejs_compat` on Cloudflare Workers, Node.js, Deno, Bun).

## Decision

`src/middleware/context-storage/index.ts` is the sole permitted `node:async_hooks` import inside `src/`. It MUST hold a single module-private `AsyncLocalStorage<Context>` instance, bind each request exclusively via `await asyncLocalStorage.run(c, next)`, and expose two distinct readers: `tryGetContext()` returning `Context<E> | undefined` when invoked outside a middleware scope, and `getContext()` throwing `new Error('Context is not available')` when no store is active. No other module in `src/` may import `context-storage` or `node:async_hooks`.

## Why

- Confining `node:async_hooks` to an opt-in subpath middleware (`hono/context-storage`) preserves zero-Node portability for apps that do not import it.
- Separating `tryGetContext()` from `getContext()` lets shared libraries check for optional request context without catching exceptions while giving route helpers a non-nullable return type.
- Scoping via `asyncLocalStorage.run(c, next)` ensures concurrent interleaved async requests never cross-contaminate `Context` state.
- Rejected: enabling `AsyncLocalStorage` globally in `HonoBase` — would break pure edge runtimes without `node:async_hooks` and penalize every request.

## Consequences

- Consumers on Cloudflare Workers must enable the `nodejs_compat` compatibility flag to use `hono/context-storage`.
- `contextStorage()` must be registered before any middleware or handler that calls `getContext()`.

## Reuse

Use `contextStorage`, `getContext`, and `tryGetContext` from `src/middleware/context-storage/index.ts` instead of introducing new `AsyncLocalStorage` instances elsewhere in `src/`.
