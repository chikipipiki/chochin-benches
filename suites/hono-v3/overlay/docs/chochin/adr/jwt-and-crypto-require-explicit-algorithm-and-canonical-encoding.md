---
status: accepted
date: 2026-11-29
tags: [utils, security]
scope:
  - src/utils/jwt/**
  - src/utils/crypto.ts
  - src/utils/encode.ts
exemplars:
  - {path: src/utils/jwt/jwt.ts, symbol: isTokenHeader}
  - {path: src/utils/crypto.ts, symbol: sha256}
supersedes: []
superseded-by: null
---

# JWT and crypto utilities require explicit algorithms, Web Crypto, and canonical encoding

## Context

Cryptographic token verification fails catastrophically when implementations accept attacker-controlled `alg` headers (algorithm confusion / `alg: none`), ignore critical (`crit`) headers, accept malleable non-canonical base64url signatures, or depend on Node-only crypto APIs.

## Decision

Token signing and verification under `src/utils/jwt/**`, `src/utils/crypto.ts`, and `src/utils/encode.ts` MUST use Web Crypto (`crypto.subtle`), require an explicit caller-supplied algorithm allowlist (never trusting an unverified header `alg`, rejecting `alg: none` and any `crit` header), enforce canonical unpadded base64url encoding/decoding, and throw typed `Jwt*` error subclasses from `src/utils/jwt/types.ts` instead of generic `Error`.

## Why

- Explicit caller-supplied `alg` closes HMAC/RSA key-confusion attacks.
- Canonical signature encoding prevents signature malleability bypasses against replay caches.
- Typed `Jwt*` errors allow middlewares to distinguish expired vs. malformed vs. signature-mismatched tokens cleanly.
- Rejected: accepting `alg` implicitly from the decoded JWT header when caller omits it — historical CVE class.

## Consequences

- New token/signature utilities must expose explicit `alg` options and reject unknown or `crit` header extensions.

## Reuse

Use `encodeBase64Url`/`decodeBase64Url` from `src/utils/encode.ts`, `crypto.subtle` via `src/utils/crypto.ts`, and `isTokenHeader` / `Jwt*` error classes from `src/utils/jwt/`.
