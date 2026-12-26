---
status: accepted
date: 2026-11-29
tags: [middleware, http]
scope:
  - src/middleware/**
exemplars:
  - {path: src/middleware/cors/index.ts, symbol: cors}
  - {path: src/middleware/etag/index.ts, symbol: RETAINED_304_HEADERS}
supersedes: []
superseded-by: null
---

# Vary headers are always appended, never overwritten

## Context

Multiple middlewares (CORS, compression, language negotiation, custom API-versioning, caching) condition responses on different request headers. Calling `c.header('Vary', 'Origin')` or `c.res.headers.set('Vary', ...)` erases `Vary` directives set by downstream routes or sibling middlewares, causing CDN cache poisoning.

## Decision

Any middleware whose response varies by a request header (`Origin`, `Accept-Encoding`, `Accept-Language`, `Authorization`, `Access-Control-Request-Headers`, or custom negotiation headers) MUST append via `c.header('Vary', headerName, { append: true })` or `c.res.headers.append('Vary', headerName)` — never `set('Vary', ...)` — and MUST apply the `Vary` header after `await next()` (or directly on early-return preflight responses).

## Why

- `append: true` preserves every `Vary` token emitted by inner handlers and outer middlewares.
- Applying `Vary` after `await next()` ensures downstream `c.res` replacements do not discard the header.
- Rejected: reading, splitting, deduplicating, and calling `set('Vary', ...)` manually unless deduplicating an already-present token — plain `append` avoids clobbering concurrent middlewares.

## Consequences

- Tests for header-dependent middlewares should verify that a pre-existing `Vary` value from a downstream route is preserved alongside the middleware's token.

## Reuse

Follow `c.header('Vary', 'Origin', { append: true })` and `c.res.headers.append('Vary', ...)` in `src/middleware/cors/index.ts`.
