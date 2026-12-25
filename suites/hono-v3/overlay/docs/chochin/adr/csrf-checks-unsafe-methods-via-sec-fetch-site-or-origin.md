---
status: accepted
date: 2026-11-29
tags: [middleware, security]
scope:
  - src/middleware/csrf/**
exemplars:
  - {path: src/middleware/csrf/index.ts, symbol: csrf}
supersedes: []
superseded-by: null
---

# CSRF middleware guards unsafe simple-content requests via Sec-Fetch-Site or Origin

## Context

Cross-site HTML forms and `navigator.sendBeacon` can trigger state-changing requests without a CORS preflight using `application/x-www-form-urlencoded`, `multipart/form-data`, `text/plain`, or `text/ping`. Modern browsers attach `Sec-Fetch-Site`, while older clients and non-browser callers rely on `Origin`; missing both headers on an unsafe request must not silently bypass protection.

## Decision

`csrf()` in `src/middleware/csrf/index.ts` MUST skip safe methods (`GET`, `HEAD`, `OPTIONS`) and non-CSRF content types, treating a missing `Content-Type` header as `'text/plain'` so bodiless or untyped unsafe requests remain checked. For guarded requests, it MUST allow the request if EITHER `Sec-Fetch-Site` (validated against the closed 4-value set `'same-origin' | 'same-site' | 'none' | 'cross-site'`, defaulting to `'same-origin'`) OR `Origin` (defaulting to exact equality with `new URL(c.req.url).origin`) passes its configured predicate, and MUST fail closed with `new HTTPException(403, { res })` when both headers are absent or rejected.

## Why

- Accepting either `Sec-Fetch-Site` or `Origin` avoids false positives when a client omits one header while still blocking cross-site browser submissions that carry untrusted values for both.
- Narrowing `Sec-Fetch-Site` with `isSecFetchSite()` prevents arbitrary user-supplied strings from reaching custom predicates.
- Defaulting missing `Content-Type` to `text/plain` closes a bypass where form-like requests omit the header.
- Rejected: blocking `application/json` requests — browsers already require a CORS preflight for cross-origin JSON requests.

## Consequences

- Non-browser API clients sending `POST` with `text/plain`, form-encoded bodies, or no `Content-Type` must send an allowed `Origin` or `Sec-Fetch-Site` header (or use `application/json`).

## Reuse

Follow `isSafeMethodRe`, `isCsrfContentTypeRe`, `isAllowedSecFetchSite`, and `isAllowedOrigin` in `src/middleware/csrf/index.ts`.
