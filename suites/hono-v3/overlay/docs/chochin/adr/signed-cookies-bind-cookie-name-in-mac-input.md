---
status: accepted
date: 2026-12-10
tags: [helper, security, utils]
scope:
  - src/utils/cookie.ts
  - src/helper/cookie/**
exemplars:
  - {path: src/utils/cookie.ts, symbol: serializeSigned}
  - {path: src/utils/cookie.ts, symbol: parseSigned}
supersedes: []
superseded-by: null
---

# Signed cookies bind cookie name and value with a 0xFF domain separator in HMAC input

## Context

Signing only a cookie's value allows an attacker who holds a valid signed cookie `a=value.sig` to replay that exact `value.sig` under another cookie name `b=value.sig` signed with the same secret. Using plain UTF-8 concatenation (`name=value`) also risks collisions with legacy v4 signatures over plain string values.

## Decision

Signed cookie generation and verification in `src/utils/cookie.ts` (and callers under `src/helper/cookie/**`) MUST compute the HMAC-SHA256 input over `[0xff, ...UTF8(name + '=' + value)]` via `signedData(name, value)`, binding both the cookie name and value while prefixing a `0xFF` byte that cannot occur in valid UTF-8.

## Why

- Binding `name` into the MAC prevents cross-cookie value/signature swapping between cookies sharing a secret.
- Because a cookie name cannot contain `=`, `name + '=' + value` is unambiguous.
- Prefixing `0xFF` (invalid in UTF-8 per RFC 3629) guarantees domain separation from any legacy v4 plain-string signature.
- Rejected: signing `value` alone or plain UTF-8 `${name}=${value}` — vulnerable to cross-cookie replay or v4 plain-string collisions.

## Consequences

- Any cookie signing helper or verification path must pass both cookie `name` and `value` into `signedData` / `makeSignature` / `verifySignature`.

## Reuse

Follow `signedData`, `makeSignature`, `verifySignature`, `serializeSigned`, and `parseSigned` in `src/utils/cookie.ts`.
