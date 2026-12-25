---
status: accepted
date: 2026-11-29
tags: [helper, security, http]
scope:
  - src/helper/proxy/**
  - src/helper/cookie/**
exemplars:
  - {path: src/helper/proxy/index.ts, symbol: proxy}
  - {path: src/helper/cookie/index.ts, symbol: setCookie}
supersedes: []
superseded-by: null
---

# Proxy and cookie helpers enforce RFC hop-by-hop stripping and cookie prefix security

## Context

Forwarding incoming request headers verbatim to an upstream origin breaks HTTP/1.1 framing and leaks hop-by-hop or wrong `Host` headers. Similarly, setting cookies with `__Secure-` or `__Host-` prefixes without enforcing RFC 6265bis attributes silently creates invalid or insecure cookies.

## Decision

Proxy helpers under `src/helper/proxy/**` MUST strip hop-by-hop headers (`connection`, `keep-alive`, `proxy-authenticate`, `proxy-authorization`, `te`, `trailer`, `transfer-encoding`, `upgrade`) and MUST NOT forward the incoming `host` header verbatim to a different upstream target. Cookie helpers under `src/helper/cookie/**` MUST enforce `__Secure-` (`secure: true`) and `__Host-` (`secure: true`, `path: '/'`, no `domain`) prefix constraints and validate names/values against control characters and lone quotes.

## Why

- Stripping hop-by-hop headers prevents request smuggling and upstream TLS/SNI mismatches.
- Enforcing cookie prefixes at helper call time catches misconfiguration immediately instead of letting browsers silently drop security cookies.
- Rejected: trusting callers to remember `secure: true` on `__Host-` cookies — easy to misconfigure in dev/prod parity gaps.

## Consequences

- Proxy and cookie helper changes must keep explicit negative tests for hop-by-hop headers and invalid prefix combinations.

## Reuse

Reuse the header filtering in `src/helper/proxy/index.ts` and the prefix validation in `src/helper/cookie/index.ts` and `src/utils/cookie.ts`.
