---
status: accepted
date: 2026-11-29
tags: [middleware, security, http]
scope:
  - src/middleware/body-limit/**
exemplars:
  - {path: src/middleware/body-limit/index.ts, symbol: bodyLimit}
supersedes: []
superseded-by: null
---

# Body-limit middleware trusts Content-Length only without Transfer-Encoding and caps streaming buffers

## Context

Request size enforcement protects handlers from memory exhaustion. However, RFC 7230 specifies that `Transfer-Encoding` takes precedence over `Content-Length`, and chunked or length-less requests have no trustworthy header size. Buffering incoming chunks in an array of small `Uint8Array`s also lets an attacker send tiny 1-byte chunks to exhaust allocator overhead below `maxSize`.

## Decision

`bodyLimit()` in `src/middleware/body-limit/index.ts` MUST pass through bodiless requests (`!c.req.raw.body`) immediately, MUST use the `Content-Length` fast-path check ONLY when `content-length` is present AND `transfer-encoding` is absent, and MUST otherwise drain `c.req.raw.body` up front before `next()` into a single doubling `Uint8Array` capped at `maxSize`. Exceeding `maxSize` MUST invoke `onError(c)` (defaulting to `HTTPException(413)`) before the route handler runs. Once verified, it MUST replace `c.req.raw` with `new Request(c.req.raw, { body: buffer.subarray(0, size) })` so downstream handlers can still consume the body.

## Why

- Ignoring `Content-Length` whenever `Transfer-Encoding` is set closes request-smuggling bypasses where a small `Content-Length` masks a large chunked payload.
- Doubling a single contiguous `Uint8Array` bounded by `maxSize` keeps memory proportional to `maxSize` even under adversarial 1-byte chunking.
- Draining before `next()` guarantees the size cap is enforced regardless of whether or how the downstream handler reads the request body.
- Rejected: wrapping `c.req.raw.body` in a lazy counting `TransformStream` — skips enforcement if a downstream middleware or handler ignores or short-circuits reading the stream.

## Consequences

- Chunked requests passing `bodyLimit` are buffered in memory up to `maxSize` before reaching the handler; routes streaming multi-gigabyte uploads should apply `bodyLimit` selectively.

## Reuse

Follow the `Transfer-Encoding` guard and bounded doubling-buffer loop in `src/middleware/body-limit/index.ts`.
