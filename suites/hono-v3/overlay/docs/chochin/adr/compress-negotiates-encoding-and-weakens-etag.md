---
status: accepted
date: 2026-11-29
tags: [middleware, http]
scope:
  - src/middleware/compress/**
exemplars:
  - {path: src/middleware/compress/index.ts, symbol: compress}
supersedes: []
superseded-by: null
---

# Compress middleware negotiates Accept-Encoding, varies before fallback, and weakens strong ETags

## Context

Compressing already-encoded payloads, `206 Partial Content` byte ranges, tiny bodies, or `Cache-Control: no-transform` responses corrupts transfers or wastes CPU. Furthermore, omitting `Vary: Accept-Encoding` when falling back to identity encoding allows shared caches to serve an uncompressed response to clients that accept `gzip`, and retaining a strong `ETag` across compression violates RFC 9110 because compressed bytes differ from the original representation.

## Decision

`compress()` in `src/middleware/compress/index.ts` MUST skip responses that have status `206`, carry `Content-Encoding` or `Transfer-Encoding`, have a known `Content-Length` below `threshold` (default `1024`), fail `contentTypeFilter` (default `COMPRESSIBLE_CONTENT_TYPE_REGEX`), or specify `Cache-Control: no-transform`. For eligible responses, it MUST add `Vary: Accept-Encoding` (unless `Vary` is already `*` or includes `Accept-Encoding`) BEFORE evaluating `Accept-Encoding` negotiation. It MUST select the highest `q > 0` encoding (`gzip` prioritized over `deflate` on ties), pipe `ctx.res.body` through `new CompressionStream(encoding)` (omitting the body on `HEAD`), delete `Content-Length`, set `Content-Encoding`, and prefix any strong `ETag` with `W/`.

## Why

- Adding `Vary: Accept-Encoding` prior to checking `selectEncoding()` complies with RFC 9110 §12.5.5 because serving identity when `Accept-Encoding` is missing is still a negotiated representation.
- Deleting `Content-Length` prevents truncated bodies when the compressed byte length differs from the original.
- Weakening strong `ETag` headers preserves conditional cache correctness for compressed representations.
- Rejected: compressing `206 Partial Content` — `Content-Range` offsets refer to uncompressed bytes.

## Consequences

- `compress()` must rely only on Web Standard `CompressionStream` (`gzip`, `deflate`) with no Node `zlib` imports.
- Streaming responses without `Content-Length` bypass the threshold check and are compressed whenever their `Content-Type` is compressible.

## Reuse

Follow `selectEncoding`, `shouldTransform`, and the `ETag` weakening logic in `src/middleware/compress/index.ts`.
