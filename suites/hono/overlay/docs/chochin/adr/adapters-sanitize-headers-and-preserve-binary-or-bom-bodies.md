---
status: accepted
date: 2026-11-29
tags: [adapter, http]
scope:
  - src/adapter/**
exemplars:
  - {path: src/adapter/aws-lambda/handler.ts, symbol: sanitizeHeaderValue}
  - {path: src/adapter/lambda-edge/handler.ts, symbol: handle}
supersedes: []
superseded-by: null
---

# Runtime adapters sanitize non-ASCII headers, keep Set-Cookie multi-valued, and preserve BOM/binary bodies

## Context

Cloud event payloads (AWS API Gateway, ALB, Lambda@Edge) carry raw header strings that may contain non-ASCII characters (throwing `TypeError` in Web `Headers`), multiple `Set-Cookie` headers (which break if joined with `,`), and binary or UTF-8 BOM text bodies (which `TextDecoder` corrupts by default by stripping leading `\uFEFF`).

## Decision

Runtime adapters under `src/adapter/**` converting platform events to/from Web `Request` and `Response` MUST: (1) sanitize non-ASCII header values (`[^\x00-\x7F]`) before constructing `Headers`, (2) preserve multiple `Set-Cookie` headers separately (using `headers.getSetCookie()` or multi-value structures, never comma-joining them), and (3) preserve exact body bytes — including leading UTF-8 BOMs (`new TextDecoder('utf-8', { ignoreBOM: true })`) and base64-encoded binary payloads.

## Why

- Web `Headers.append()` throws synchronously on characters > `0x7F`, turning malformed client headers into uncaught 500s.
- Comma-joining `Set-Cookie` corrupts `Expires=Wed, 21 Oct ...` attributes across browsers.
- `new TextDecoder()` without `{ ignoreBOM: true }` silently drops leading UTF-8 BOM bytes in Lambda responses.
- Rejected: naive `Object.fromEntries(res.headers)` serialization — silently collapses duplicate `Set-Cookie` headers.

## Consequences

- Adapter changes must include tests for non-ASCII incoming headers, multiple `Set-Cookie` response headers, binary bodies, and leading UTF-8 BOMs.

## Reuse

Follow `sanitizeHeaderValue` and body encoding/decoding in `src/adapter/aws-lambda/handler.ts` and `src/adapter/lambda-edge/handler.ts`.
