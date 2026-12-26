---
status: accepted
date: 2026-11-29
tags: [utils, architecture]
scope:
  - src/utils/**
exemplars:
  - {path: src/utils/buffer.ts, symbol: timingSafeEqual}
  - {path: src/utils/mime.ts, symbol: getMimeType}
supersedes: []
superseded-by: null
---

# src/utils/ stays a stateless leaf layer with no upward domain imports

## Context

`src/utils/` is shared by core (`src/hono-base.ts`, `src/context.ts`), middlewares, helpers, routers, JSX, client, and validators. If a utility imports from a higher layer (`middleware`, `adapter`, `router`, `jsx`, `client`, `validator`) or holds mutable request state in module scope, circular dependencies and cross-request leaks appear across the entire framework.

## Decision

Modules under `src/utils/` MUST NOT import from `src/middleware/`, `src/adapter/`, `src/router/`, `src/jsx/`, `src/client/`, or `src/validator/`. Every utility function MUST remain pure/stateless with respect to request lifecycles (no module-level mutable request caches) and rely strictly on Web Standard APIs.

## Why

- Keeping `src/utils/` at the bottom of the dependency DAG guarantees clean tree-shaking for every subpath export (`hono/client`, `hono/tiny`, `hono/utils/*`).
- Stateless utilities are safe under concurrent isolate execution in Cloudflare Workers, Deno, and Bun.
- Rejected: letting `src/utils/` pull in `src/middleware/` helpers — creates circular imports and pulls server code into browser bundles (`hono/client`).

## Consequences

- Any helper shared between two higher layers belongs in `src/utils/` and must depend only on `src/utils/` or root types (`src/types.ts`, `src/http-exception.ts`).

## Reuse

Structure new utilities like `src/utils/buffer.ts` and `src/utils/mime.ts`, exporting pure functions and narrow types.
