---
status: accepted
date: 2026-11-29
tags: [adapter]
scope:
  - adapters/cloudflare-workers/**
exemplars:
  - {path: adapters/cloudflare-workers/src/serve-static.ts, symbol: serveStatic}
  - {path: adapters/cloudflare-workers/src/utils.ts, symbol: getContentFromKVAsset}
  - {path: adapters/cloudflare-workers/src/websocket.ts, symbol: upgradeWebSocket}
supersedes: []
superseded-by: null
---

# Cloudflare Workers adapter confines KV asset streams and WebSocketPair to the Workers package

## Context

Cloudflare Workers runs `app.fetch(request, env, ctx)` natively without a handler wrapper, so `@hono/cloudflare-workers` exists specifically to bridge Workers-only runtime primitives: static KV asset manifests (`__STATIC_CONTENT` / `__STATIC_CONTENT_MANIFEST`), `WebSocketPair` upgrades, and `cf-connecting-ip` connection info.

## Decision

`@hono/cloudflare-workers` (`adapters/cloudflare-workers/**`) MUST keep Workers-only globals and non-standard `Response` init properties confined to its package boundary: (1) `getContentFromKVAsset()` MUST resolve manifest entries from `options.manifest` or `__STATIC_CONTENT_MANIFEST` and fetch KV values as `{ type: 'stream' }` from `options.namespace`, `c.env.__STATIC_CONTENT`, or `__STATIC_CONTENT`; the package root (`src/index.ts`) MUST re-export the ES-module `serveStatic` wrapper (`serve-static-module.ts`), omitting the legacy service-worker `namespace` option; (2) `upgradeWebSocket` MUST build on `defineWebSocketHelper` from `hono/ws`, instantiate `WebSocketPair`, call `server.accept()`, type events as `Omit<WSEvents<WebSocket>, 'onOpen'>` (because Workers does not emit `open` on accepted server sockets), and return `new Response(null, { status: 101, webSocket: client })`; and (3) `getConnInfo` MUST read `cf-connecting-ip`.

## Why

- Streaming KV assets via `{ type: 'stream' }` avoids buffering static files in Workers isolate memory before handing them to core `hono/serve-static`.
- Omitting `onOpen` from the Cloudflare Workers `UpgradeWebSocket` event type prevents users from registering handlers that Cloudflare's runtime will never invoke.
- Keeping `WebSocketPair` and `__STATIC_CONTENT*` inside `adapters/cloudflare-workers/` keeps core `src/` free of `workerd`-specific globals.
- Rejected: exposing a `handle(app)` wrapper for Workers — Workers' native module syntax already invokes `export default app` directly via `app.fetch`.

## Consequences

- `serveStatic` in `@hono/cloudflare-workers` is deprecated in favor of Cloudflare Static Assets, so new static-serving features should target core `hono/serve-static` rather than expanding KV asset logic.

## Reuse

Follow `adapters/cloudflare-workers/src/serve-static.ts`, `adapters/cloudflare-workers/src/utils.ts`, and `adapters/cloudflare-workers/src/websocket.ts` for Workers-specific bindings.
