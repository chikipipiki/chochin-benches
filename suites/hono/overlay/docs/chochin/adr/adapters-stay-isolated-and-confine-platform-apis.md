---
status: accepted
date: 2026-11-29
tags: [adapter, architecture]
scope:
  - src/adapter/**
exemplars:
  - {path: src/adapter/aws-lambda/handler.ts, symbol: handle}
  - {path: src/adapter/bun/serve-static.ts, symbol: serveStatic}
supersedes: []
superseded-by: null
---

# Runtime adapters stay isolated from each other and confine platform APIs to the boundary

## Context

`src/adapter/` bridges 9 deployment runtimes (`aws-lambda`, `bun`, `cloudflare-pages`, `cloudflare-workers`, `deno`, `lambda-edge`, `netlify`, `service-worker`, `vercel`), each shipped as a separate subpath export (`hono/<platform>`). Cross-importing between adapters drags Node, Bun, or Deno builtins into incompatible runtimes.

## Decision

Each runtime adapter under `src/adapter/<platform>/` MUST NOT import from any sibling `src/adapter/<other>/` directory. Platform-specific `node:*` imports and runtime globals (`Deno`, `Bun`, `caches`) are permitted ONLY inside that platform's adapter directory and MUST be translated at the boundary into Web Standard `Request` / `Response` objects before invoking `app.fetch`.

## Why

- Zero cross-adapter edges ensure `hono/cloudflare-workers` never pulls in `node:stream/promises` from `hono/aws-lambda`.
- Translating platform events at the outer edge keeps every route handler and middleware 100% portable.
- Rejected: sharing a common `src/adapter/shared-node.ts` across serverless adapters — couples Node-backed and edge-only adapters.

## Consequences

- Shared platform-agnostic logic needed by multiple adapters (e.g., base64 encoding, static-file resolution) belongs in `src/utils/` or `src/middleware/serve-static/`.

## Reuse

Follow the boundary translation in `src/adapter/aws-lambda/handler.ts` and the thin wrapper in `src/adapter/bun/serve-static.ts`.
