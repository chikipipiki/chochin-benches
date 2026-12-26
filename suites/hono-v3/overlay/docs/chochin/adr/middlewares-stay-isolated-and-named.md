---
status: accepted
date: 2026-11-29
tags: [middleware, architecture]
scope:
  - src/middleware/**
exemplars:
  - {path: src/middleware/cors/index.ts, symbol: cors}
  - {path: src/middleware/etag/index.ts, symbol: etag}
supersedes: []
superseded-by: null
---

# Built-in middlewares stay isolated, named, and non-mutating on options

## Context

Each middleware under `src/middleware/<name>/` is published as an independent subpath export (`hono/<name>`). Tight coupling between middlewares inflates tree-shaken bundles, anonymous arrow handlers obscure stack traces, and mutating caller-supplied option objects causes subtle bugs when options are reused across routes.

## Decision

Middlewares under `src/middleware/<name>/` MUST NOT import from sibling `src/middleware/<other>/` directories (extract shared logic to `src/utils/` or `src/helper/` instead). Each factory MUST return a named `async function <name>(c, next)` handler typed as `MiddlewareHandler`, and MUST compute defaults into a new object or local variables rather than mutating the caller's `options` argument.

## Why

- Zero cross-middleware edges keep every `hono/<name>` subpath independently tree-shakable.
- Named handler functions surface clearly in stack traces and `inspectRoutes` diagnostics.
- Rejected: mutating `options.foo = default` in place (an older pattern still seen in a few legacy files) — breaks frozen or shared config objects.

## Consequences

- Shared helpers needed by two middlewares must be promoted to `src/utils/` before reuse.
- New and updated middlewares copy defaults via `{ ...defaults, ...options }` or local `const` bindings.

## Reuse

Follow the `const opts = { ...defaults, ...options } satisfies ...` and `return async function <name>(c, next)` pattern in `src/middleware/cors/index.ts` and `src/middleware/etag/index.ts`.
