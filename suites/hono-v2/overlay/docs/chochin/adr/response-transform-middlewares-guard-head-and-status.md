---
status: accepted
date: 2026-11-29
tags: [middleware, http]
scope:
  - src/middleware/**
exemplars:
  - {path: src/middleware/etag/index.ts, symbol: etag}
  - {path: src/middleware/compress/index.ts, symbol: compress}
supersedes: []
superseded-by: null
---

# Response-transform middlewares guard HEAD, non-OK, and bodiless statuses safely

## Context

Post-processing middlewares (ETag, compression, caching, pretty-JSON, custom encoders) inspect or replace `c.res` after `await next()`. Reading a body stream without cloning, wrapping a `204`/`304` response with a body, or stripping headers on `HEAD` requests causes runtime stream-locked crashes or RFC 9110 violations.

## Decision

Middlewares that inspect or transform `c.res` after `await next()` MUST: (1) skip non-`ok` responses and bodiless `204`/`304` statuses unless explicitly handling them, (2) preserve computed headers on `HEAD` requests without attaching a response body, (3) read bodies via `res.clone()` when the original body may still be returned, and `await res.body?.cancel()` before replacing `c.res`, and (4) retain RFC 9110 `RETAINED_304_HEADERS` (`cache-control`, `content-location`, `date`, `etag`, `expires`, `vary`) when emitting `304 Not Modified`.

## Why

- Canceling discarded `ReadableStream` bodies prevents resource leaks in Workers, Deno, and Node `undici`.
- Handling `HEAD` symmetrically with `GET` keeps caches and proxies consistent.
- Rejected: reading `await c.res.arrayBuffer()` unconditionally — locks the stream even when the transform decides not to rewrite the response.

## Consequences

- Post-response middlewares must test `HEAD`, `204`, non-`2xx`, and streaming responses explicitly.

## Reuse

Follow `res.clone()`, `await res.body?.cancel()`, and `RETAINED_304_HEADERS` in `src/middleware/etag/index.ts` and `HEAD` handling in `src/middleware/compress/index.ts`.
