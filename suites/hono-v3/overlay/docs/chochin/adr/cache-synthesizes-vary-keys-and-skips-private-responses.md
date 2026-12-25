---
status: accepted
date: 2026-11-29
tags: [middleware, http]
scope:
  - src/middleware/cache/**
exemplars:
  - {path: src/middleware/cache/index.ts, symbol: cache}
supersedes: []
superseded-by: null
---

# Cache middleware builds synthetic Vary-scoped keys and skips uncacheable or private responses

## Context

The Web Standard Cache API (`globalThis.caches`) keys entries by URL and is absent on runtimes like Node.js. Naively caching by raw `c.req.url` collides across `GET` vs `QUERY` requests or varying headers, while storing responses with `Set-Cookie`, `Cache-Control: private|no-store|no-cache`, or `Authorization`-bearing requests leaks user-specific data across clients.

## Decision

`cache()` in `src/middleware/cache/index.ts` MUST degrade to a pass-through no-op when `globalThis.caches` is undefined and MUST throw at setup time if `options.vary` includes `'*'`. At request time, it MUST bypass caching for methods other than `GET` and `QUERY`, for any request with an `Authorization` header, and for `QUERY` bodies exceeding `maxQueryBodySize` (default 64 KiB) or when Web Crypto is absent. It MUST build cache keys under a synthetic URL (`/.hono/cache`) encoding the key, method, configured `Vary` header pairs, and (for `QUERY`) a SHA-256 digest of representation metadata plus body. After `await next()`, it MUST skip storing responses outside `cacheableStatusCodes` (default `[200]`) or carrying `Set-Cookie`, `Cache-Control: private|no-store|no-cache`, or unconfigured `Vary` directives, and MUST store `c.res.clone()` via `c.executionCtx.waitUntil(...)` unless `options.wait` is `true`.

## Why

- Synthetic cache-key URLs separate `GET`, `QUERY`, and `Vary` variants cleanly inside Cache API stores that ignore `Vary` headers natively.
- Refusing to cache responses whose `Vary` contains headers not listed in `options.vary` prevents cross-variant cache poisoning.
- Using `waitUntil` by default avoids blocking response delivery on Workers while `wait: true` supports runtimes like Deno that lack `ExecutionContext`.
- Rejected: crashing at startup when `globalThis.caches` is absent — prevents local development and cross-runtime apps from sharing middleware stacks.

## Consequences

- `cache({ wait: true })` is required on runtimes without `c.executionCtx.waitUntil`.
- Cancelling an oversized `QUERY` body clone must not be awaited (`void reader.cancel().catch(() => {})`) because cloned stream cancellation can deadlock on the original stream.

## Reuse

Follow `createCacheKey`, `createQueryDigest`, and `shouldSkipCache` in `src/middleware/cache/index.ts`.
