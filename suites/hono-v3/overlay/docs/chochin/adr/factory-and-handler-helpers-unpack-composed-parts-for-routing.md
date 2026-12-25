---
status: accepted
date: 2026-11-29
tags: [helper, architecture]
scope:
  - src/helper/factory/**
  - src/helper/handler/**
exemplars:
  - {path: src/helper/factory/index.ts, symbol: createFactory}
  - {path: src/helper/handler/compose-handlers.ts, symbol: composeHandlers}
  - {path: src/helper/handler/define-handler.ts, symbol: defineHandler}
supersedes: []
superseded-by: null
---

# Factory and handler helpers unpack composed parts onto the router while preserving Env/Input types

## Context

Extracting route handlers and middlewares out of `app.get(...)` calls breaks TypeScript inference for `Env`, `Variables`, and validator `Input` unless wrapped in typed builders. Wrapping multi-step handler chains inside an opaque function, however, hides inner middlewares from `HonoBase` route registration and `inspectRoutes()`, or loses `app.onError` handling when invoked standalone.

## Decision

`defineMiddleware()` MUST remain a zero-overhead identity function preserving `Env`/`Input` types, and `Factory` (`createFactory()`) MUST bind shared `Env`, `defaultAppOptions`, and `initApp` hooks while delegating `defineHandler` and `defineMiddleware` without extra runtime wrappers. `composeHandlers()` in `src/helper/handler/compose-handlers.ts` MUST return a single handler untouched (`handlers.length === 1`), and for multi-handler chains MUST attach `[HANDLER_PARTS]: handlers` so `HonoBase.#addRoute` unpacks and registers each middleware/handler individually on the router while preserving an inline `c.errorHandler`-aware dispatch wrapper for standalone invocation. `defineHandler()` MUST build on `composeHandlers()`, validate Standard Schema targets before running the handler (throwing `HTTPException(400)` for request failures and `HTTPException(500)` for response failures), convert plain return values via `toResponse()`, and attach `.validations` metadata on both the outer and leaf handler for introspection.

## Why

- Unpacking `[HANDLER_PARTS]` in `HonoBase.#addRoute` makes `app.get('/me', composeHandlers(auth, handler))` execute identically to `app.get('/me', auth, handler)` without nested composer overhead.
- Keeping an inline `c.errorHandler` dispatch loop on the returned function allows direct unit testing or invocation outside `HonoBase`.
- Standard Schema integration in `defineHandler()` supports Zod, Valibot, ArkType, and custom schemas with zero runtime dependencies.
- Rejected: composing handlers exclusively inside a closure without `[HANDLER_PARTS]` — prevents `HonoBase`'s single-handler fast path and obscures middleware names in `inspectRoutes()`.

## Consequences

- Any new handler-combining helper that wraps multiple middlewares must attach `[HANDLER_PARTS]` so `HonoBase` flattens them at registration time.

## Reuse

Follow `createFactory` in `src/helper/factory/index.ts`, `composeHandlers` in `src/helper/handler/compose-handlers.ts`, and `defineHandler` in `src/helper/handler/define-handler.ts`.
