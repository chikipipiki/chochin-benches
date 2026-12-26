---
status: accepted
date: 2026-11-29
tags: [http, middleware]
scope:
  - src/http-exception.ts
  - src/middleware/**
  - src/validator/**
exemplars:
  - {path: src/http-exception.ts, symbol: HTTPException}
  - {path: src/middleware/basic-auth/index.ts, symbol: basicAuth}
supersedes: []
superseded-by: null
---

# Fatal request rejections throw HTTPException instead of silent responses or raw Error

## Context

Applications register global `app.onError` handlers to log, format, or customize error responses. When a middleware or validator returns an ad-hoc `c.text(..., 401)` or throws a plain `Error`, `app.onError` either never sees the rejection or collapses it into a 500 Internal Server Error.

## Decision

Fatal request rejections in middlewares and validators (400 malformed payloads, 401/403 authentication or origin failures, 413 payload limits, 429/503 policy rejections) MUST throw `new HTTPException(status, options)` from `src/http-exception.ts`; when custom response headers or structured bodies are required (such as `WWW-Authenticate` or `Retry-After`), construct a `Response` and pass `{ res }`.

## Why

- `HTTPException` carries a typed `ContentfulStatusCode` and optional `Response` through `app.onError` while still rendering a clean default `Response` via `getResponse()`.
- Factory configuration errors (missing required options at setup time) still throw synchronous `Error` so misconfiguration fails fast at startup rather than per request.
- Rejected: returning `c.text('Unauthorized', 401)` directly in auth/security middlewares — bypasses centralized error telemetry.

## Consequences

- Every request-time rejection path in `src/middleware/**` and `src/validator/**` must import `HTTPException` from `src/http-exception.ts`.

## Reuse

Import `HTTPException` from `../../http-exception` (or `../http-exception`) and follow `src/middleware/basic-auth/index.ts` when attaching custom headers via `{ res }`.
