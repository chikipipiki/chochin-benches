---
status: accepted
date: 2026-11-29
tags: [middleware, http, security]
scope:
  - src/middleware/cors/**
exemplars:
  - {path: src/middleware/cors/index.ts, symbol: cors}
supersedes: []
superseded-by: null
---

# CORS middleware short-circuits OPTIONS preflights with 204 and omits disallowed origins

## Context

Browser CORS preflight (`OPTIONS`) requests must receive explicit allow headers without executing route business logic or returning a body. Echoing arbitrary `Origin` headers or leaving stale `Content-Type`/`Content-Length` headers on a `204 No Content` preflight breaks strict browsers and proxies.

## Decision

`cors()` in `src/middleware/cors/index.ts` MUST resolve `Access-Control-Allow-Origin` via pre-compiled origin matchers (`'*'`, exact string, string allowlist, or async callback) and omit the header completely when no origin matches. For `OPTIONS` requests, it MUST short-circuit before `await next()`, delete `Content-Length` and `Content-Type`, reflect trimmed `Access-Control-Request-Headers` (with `Vary: Access-Control-Request-Headers`) when `allowHeaders` is unconfigured, and return `new Response(null, { status: 204, statusText: 'No Content', headers: c.res.headers })`. Whenever `origin !== '*'`, it MUST append `Vary: Origin` on both preflight and post-`next()` responses.

## Why

- Short-circuiting `OPTIONS` prevents auth or mutation handlers from running on browser preflight probes.
- Omitting `Access-Control-Allow-Origin` on mismatch lets the browser enforce same-origin blocking cleanly without leaking allowed origins.
- Deleting `Content-Length` and `Content-Type` keeps `204 No Content` RFC-compliant even if an outer middleware set default headers.
- Rejected: reflecting `Origin` when `origin` is `'*'` — conflicts with explicit wildcard caching semantics and masks misconfigured credentialed CORS.

## Consequences

- `cors()` must be registered ahead of route handlers (and auth middlewares) on routes that accept cross-origin preflights.
- Callers needing dynamic per-origin credentials must supply an explicit allowlist or callback rather than `origin: '*'`.

## Reuse

Follow `findAllowOrigin`, `findAllowMethods`, and the `OPTIONS` short-circuit in `src/middleware/cors/index.ts`.
