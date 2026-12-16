---
status: accepted
date: 2026-11-29
tags: [helper, architecture]
scope:
  - src/helper/adapter/**
  - src/helper/**
exemplars:
  - {path: src/helper/adapter/index.ts, symbol: getRuntimeKey}
  - {path: src/helper/websocket/index.ts, symbol: defineWebSocketHelper}
supersedes: []
superseded-by: null
---

# Runtime detection and env access stay centralized in helper/adapter without DOM-only types

## Context

Helpers and middlewares occasionally need runtime-specific behavior or environment bindings (`workerd`, `node`, `deno`, `bun`, `fastly`, `edge-light`). Scattering ad-hoc `typeof Deno !== 'undefined'` or `process.versions` checks across helpers leads to inconsistent detection, and leaking DOM-only types (`WebSocketEventMap`, `Window`) breaks Deno and Workers typechecks.

## Decision

Code outside `src/adapter/**` MUST detect runtimes and read environment variables exclusively through `getRuntimeKey()` and `env(c)` from `src/helper/adapter/index.ts` (never sniffing globals or `process.env` directly). Public helper types under `src/helper/**` (especially `src/helper/websocket/**`) MUST remain free of DOM-only global type dependencies so `tsconfig` without `"dom"` compiles cleanly.

## Why

- Centralizing runtime detection in `src/helper/adapter/index.ts` keeps User-Agent (`navigator.userAgent`) and fallback checks consistent as runtimes evolve.
- Avoiding DOM-only types lets Node, Deno, and Workers projects typecheck without pulling `lib.dom.d.ts`.
- Rejected: reading `globalThis.process.env` inside individual helpers — fails silently on Cloudflare Workers where bindings live on `c.env`.

## Consequences

- Any new runtime target is added in one place (`Runtime` union and `getRuntimeKey` in `src/helper/adapter/index.ts`).

## Reuse

Import `env` and `getRuntimeKey` from `../adapter` (inside `src/helper/**`) or `../../helper/adapter` (inside `src/middleware/**`).
