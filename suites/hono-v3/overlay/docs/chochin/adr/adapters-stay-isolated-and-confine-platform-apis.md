---
status: accepted
date: 2026-11-29
tags: [adapter, architecture]
scope:
  - adapters/**
exemplars:
  - {path: adapters/aws-lambda/src/handler.ts, symbol: handle}
  - {path: adapters/bun/src/serve-static.ts, symbol: serveStatic}
supersedes: []
superseded-by: null
---

# Runtime adapters stay isolated from each other and confine platform APIs to the boundary

## Context

`adapters/` hosts standalone `@hono/*` deployment adapter packages (`ant`, `aws-lambda`, `bun`, `cloudflare-pages`, `cloudflare-workers`, `deno`, `lambda-edge`, `netlify`, `service-worker`, `vercel`), moved out of `src/adapter/` in Hono v5 (`#5499`). Cross-importing between adapters drags Node, Bun, or Deno builtins into incompatible runtimes.

## Decision

Each runtime adapter package under `adapters/<platform>/` MUST NOT import from any sibling `adapters/<other>/` package. Platform-specific `node:*` imports and runtime globals (`Deno`, `Bun`, `caches`) are permitted ONLY inside that platform's adapter package and MUST be translated at the boundary into Web Standard `Request` / `Response` objects before invoking `app.fetch`. Adapters that reference ambient runtime globals (such as `Deno` in `adapters/deno`) MUST declare any newly used runtime APIs in the adapter's local ambient type declarations (e.g. `adapters/deno/src/deno.d.ts`) so standalone package type-checking (`tsc -p adapters/<platform>/tsconfig.json --noEmit`) stays clean.

## Why

- Zero cross-adapter edges ensure `@hono/cloudflare-workers` never pulls in `node:stream/promises` from `@hono/aws-lambda`.
- Translating platform events at the outer edge keeps every route handler and middleware 100% portable.
- Rejected: sharing a common `adapters/shared-node.ts` across serverless adapters — couples Node-backed and edge-only adapters.

## Consequences

- Shared platform-agnostic logic needed by multiple adapters (e.g., base64 encoding, static-file resolution, SSG helpers) belongs in core `src/utils/`, `src/helper/`, or `src/middleware/`.

## Reuse

Follow the boundary translation in `adapters/aws-lambda/src/handler.ts` and the thin wrapper in `adapters/bun/src/serve-static.ts`.
