---
status: accepted
date: 2026-11-29
tags: [architecture]
scope:
  - package.json
  - src/**
exemplars:
  - {path: package.json}
  - {path: src/helper/adapter/index.ts, symbol: env}
supersedes: []
superseded-by: null
---

# Zero runtime dependencies and Web Standards only across src/

## Context

Hono runs identically across Cloudflare Workers, Deno, Bun, Fastly Compute, AWS Lambda, and Node.js. Pulling npm runtime dependencies or Node-only builtins into core, middleware, helpers, utilities, routers, or client breaks edge runtimes and bloats installs.

## Decision

Keep `package.json` free of runtime `dependencies`, use only Web Standard APIs (`Request`, `Response`, `Headers`, `URL`, `crypto.subtle`, `ReadableStream`, `TransformStream`, `TextEncoder`/`TextDecoder`) across `src/`, forbid `node:*` imports outside dedicated runtime adapters (`src/adapter/**`) and `src/middleware/context-storage/**`, and never read `process.env` directly (use `env(c)` from `src/helper/adapter/index.ts`).

## Why

- Edge runtimes (`workerd`, Fastly, Deno Deploy) lack Node globals and Node builtin modules by default.
- Zero runtime dependencies eliminate supply-chain drift and version conflicts for downstream apps.
- Rejected: conditional `require('node:...')` fallbacks inside core or middlewares — breaks static bundlers targeting Workers/browsers.

## Consequences

- Any hashing, signing, encoding, or streaming utility must build on Web Crypto and Web Streams.
- Runtime-specific bindings are injected via `c.env` and accessed through `src/helper/adapter/index.ts`.

## Reuse

Import `env` and `getRuntimeKey` from `src/helper/adapter/index.ts` for runtime-aware configuration; use `src/utils/crypto.ts`, `src/utils/encode.ts`, and `src/utils/stream.ts` instead of Node modules.
