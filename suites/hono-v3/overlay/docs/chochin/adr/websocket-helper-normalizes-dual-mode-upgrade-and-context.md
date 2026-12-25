---
status: accepted
date: 2026-11-29
tags: [helper, adapter]
scope:
  - src/helper/websocket/**
exemplars:
  - {path: src/helper/websocket/index.ts, symbol: defineWebSocketHelper}
  - {path: src/helper/websocket/index.ts, symbol: WSContext}
  - {path: src/helper/websocket/index.ts, symbol: createWSMessageEvent}
supersedes: []
superseded-by: null
---

# WebSocket helper defines a dual-mode upgrade contract and runtime-neutral WSContext

## Context

Cloudflare Workers (`WebSocketPair`), Deno (`Deno.upgradeWebSocket`), and Bun (`server.upgrade`) expose incompatible WebSocket upgrade APIs and socket objects. Route code should declare WebSocket handlers once and run identically across runtimes, both as a route middleware (`app.get('/ws', upgradeWebSocket(...))`) and as an imperative call inside a handler (`return upgradeWebSocket(c, events)`).

## Decision

`src/helper/websocket/index.ts` MUST define the runtime-agnostic contract via `defineWebSocketHelper()`, `WSContext`, and `createWSMessageEvent()`. `defineWebSocketHelper()` MUST return a dual-mode `UpgradeWebSocket` function: when invoked with `(createEvents, options)` it returns a named `upgradeWebSocket` middleware that falls through to `await next()` if the adapter returns `void` (non-upgrade request); when invoked imperatively with `(c, events, options)` it returns a `Promise<Response>` and throws `Error('Failed to upgrade WebSocket')` if the adapter declines upgrade. Adapters MUST wrap platform sockets in `WSContext` using DOM-independent types (`WSMessageEvent`, `WSBinaryType`, `WSReadyState`).

## Why

- Falling through to `next()` in middleware mode lets a route serve normal HTTP requests or chain fallback handlers when `Upgrade: websocket` is absent.
- Throwing explicitly in imperative mode surfaces failed upgrades immediately instead of returning `undefined` from a handler expecting a `Response`.
- Defining `WSMessageEvent` and `WSBinaryType` without requiring TypeScript's `DOM` lib keeps server builds clean across Deno, Bun, Workers, and Node.
- Rejected: exposing raw runtime `WebSocket` objects directly in `WSEvents` — breaks portability and forces callers to handle runtime-specific `send`/`close` signatures.

## Consequences

- Every runtime WebSocket adapter (`adapters/*/src/websocket.ts`) must build on `defineWebSocketHelper` and expose the underlying socket only via `ws.raw`.

## Reuse

Implement new runtime WebSocket adapters with `defineWebSocketHelper`, `WSContext`, and `createWSMessageEvent` from `src/helper/websocket/index.ts` (`hono/ws`).
