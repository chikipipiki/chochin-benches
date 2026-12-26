---
status: accepted
date: 2026-11-29
tags: [middleware, security, http]
scope:
  - src/middleware/secure-headers/**
exemplars:
  - {path: src/middleware/secure-headers/secure-headers.ts, symbol: secureHeaders}
  - {path: src/middleware/secure-headers/secure-headers.ts, symbol: NONCE}
supersedes: []
superseded-by: null
---

# Secure-headers precomputes static headers and evaluates dynamic CSP callbacks before next()

## Context

Security response headers (`Strict-Transport-Security`, `X-Content-Type-Options`, `Permissions-Policy`, `Content-Security-Policy`) are applied on nearly every response, while dynamic CSP nonces must be generated and stored in `Context` before downstream templates render HTML. Re-serializing static header directives on every request wastes CPU, and generating nonces after `await next()` comes too late for route handlers to read them.

## Decision

`secureHeaders()` in `src/middleware/secure-headers/secure-headers.ts` MUST apply safe defaults (`DEFAULT_OPTIONS`, keeping `crossOriginEmbedderPolicy: false` and allowing any default header to be disabled via `false` or customized via string override) and pre-compute all static header tuples once at middleware creation time. Dynamic CSP directive callbacks — including `NONCE`, which generates 16 random bytes via `crypto.getRandomValues` and stores the base64 value once per request in `ctx.set('secureHeadersNonce', nonce)` — MUST be evaluated BEFORE `await next()`. Header writes MUST occur AFTER `await next()`, skipping existing response headers when `overwrite: false`, and deleting `X-Powered-By` when `removePoweredBy` is true.

## Why

- Evaluating CSP callbacks pre-`next()` ensures `c.get('secureHeadersNonce')` is populated when downstream renderers run, and reuses the same nonce across multiple CSP directives (`scriptSrc`, `styleSrc`) on one request.
- Pre-building static header lists and kebab-cased `Permissions-Policy` / CSP strings once at setup avoids repeated regex and object iteration per request.
- Applying headers post-`next()` guarantees headers survive downstream `c.res` replacements while `overwrite: false` lets individual routes opt into custom values.
- Rejected: enabling `Cross-Origin-Embedder-Policy: require-corp` by default — breaks embedded cross-origin images and scripts without explicit opt-in.

## Consequences

- Dynamic CSP callback functions receive `(ctx, directive)` before route execution and must not rely on response state produced by `next()`.

## Reuse

Follow `DEFAULT_OPTIONS`, `getCSPDirectives`, `NONCE`, and `setHeaders` in `src/middleware/secure-headers/secure-headers.ts`.
