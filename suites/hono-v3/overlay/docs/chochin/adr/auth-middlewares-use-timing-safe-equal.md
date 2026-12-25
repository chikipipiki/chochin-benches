---
status: accepted
date: 2026-11-29
tags: [middleware, security]
scope:
  - src/middleware/**
exemplars:
  - {path: src/middleware/basic-auth/index.ts, symbol: basicAuth}
  - {path: src/utils/buffer.ts, symbol: timingSafeEqual}
supersedes: []
superseded-by: null
---

# Auth middlewares compare secrets with timingSafeEqual and emit WWW-Authenticate

## Context

Comparing API keys, passwords, bearer tokens, or HMAC signatures with `===` leaks secret length and prefix bytes through timing side channels. Inconsistent 401 responses also break HTTP clients that expect RFC 9110 `WWW-Authenticate` challenges.

## Decision

Any middleware comparing credentials, tokens, API keys, or digests MUST use `await timingSafeEqual(...)` from `src/utils/buffer.ts` (never `===` or `!==`), MUST validate required secret/verifier options synchronously at factory initialization (throwing `Error` if missing or non-string), and MUST throw `HTTPException(401, { res })` containing a properly escaped `WWW-Authenticate` header on authentication failure.

## Why

- `timingSafeEqual` hashes both inputs with Web Crypto SHA-256 and runs a constant-time XOR comparison, working across all Web Standard runtimes.
- Escaping `\` and `"` inside quoted `realm` / challenge parameters prevents header injection.
- Rejected: `node:crypto`'s `timingSafeEqual` — breaks Cloudflare Workers and browsers.

## Consequences

- Credential comparison in middlewares is always `async` (using `await timingSafeEqual`).
- Multiple credential fields (e.g., username and password) should be compared with `Promise.all` so short-circuiting does not leak which field failed.

## Reuse

Import `timingSafeEqual` from `../../utils/buffer` and follow the factory validation and `WWW-Authenticate` challenge construction in `src/middleware/basic-auth/index.ts`.
