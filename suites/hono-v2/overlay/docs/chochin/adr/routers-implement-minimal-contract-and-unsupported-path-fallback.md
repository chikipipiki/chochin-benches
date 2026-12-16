---
status: accepted
date: 2026-11-29
tags: [router, architecture]
scope:
  - src/router/**
  - src/router.ts
exemplars:
  - {path: src/router.ts, symbol: UnsupportedPathError}
  - {path: src/router/smart-router/router.ts, symbol: SmartRouter}
supersedes: []
superseded-by: null
---

# Routers implement the minimal Router<T> contract and signal fallback via UnsupportedPathError

## Context

Hono ships five interchangeable routers (`RegExpRouter`, `TrieRouter`, `LinearRouter`, `PatternRouter`, `SmartRouter`) selectable per app or preset (`hono/tiny`, `hono/quick`). `SmartRouter` probes fast routers first and falls back automatically when a route pattern is unsupported.

## Decision

Every router under `src/router/<name>/` MUST implement `Router<T>` from `src/router.ts` (`name`, `add`, `match`), depend ONLY on `src/router.ts` and `src/utils/` (never `src/middleware/`, `src/helper/`, `src/adapter/`, or `src/jsx/`), and throw `UnsupportedPathError` (never a generic `Error`) whenever a route pattern exceeds what that router can compile.

## Why

- `SmartRouter` catches `UnsupportedPathError` specifically to advance to the next router while re-throwing genuine programming bugs.
- Keeping `src/router/**` decoupled from `Context`, middlewares, and adapters keeps `hono/tiny` tiny and lets routers remain generic over handler type `T`.
- Rejected: returning `null` from `add()` to signal unsupported routes — forces every caller to check return values and breaks `Router<T>`'s `void` signature.

## Consequences

- New routers or path features that cannot handle a syntax (e.g., complex regex constraints) must throw `new UnsupportedPathError(...)` so `SmartRouter` seamlessly delegates to `TrieRouter`.

## Reuse

Implement `Router<T>` and import `UnsupportedPathError` from `../../router`, following `src/router/smart-router/router.ts`.
