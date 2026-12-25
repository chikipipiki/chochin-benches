---
status: accepted
date: 2026-11-29
tags: [middleware, http]
scope:
  - src/middleware/etag/**
exemplars:
  - {path: src/middleware/etag/index.ts, symbol: etag}
  - {path: src/middleware/etag/digest.ts, symbol: generateDigest}
supersedes: []
superseded-by: null
---

# ETag middleware hashes response streams incrementally in 256 KiB chunks with weak comparison

## Context

Computing an ETag by calling `await res.arrayBuffer()` buffers the entire response body in memory, risking OOM on large downloads in memory-constrained edge isolates. Conversely, re-hashing responses that already carry a handler-supplied `ETag` wastes CPU, and strict byte-for-byte `If-None-Match` string equality rejects valid weak tags (`W/"..."`).

## Decision

`etag()` in `src/middleware/etag/index.ts` MUST run only on `GET`, `HEAD`, and `QUERY` responses where `c.res.ok` is true, MUST reuse any existing `ETag` response header without reading the body, and MUST fail open when `crypto.subtle` is absent and no custom `generateDigest` was provided. When computing a digest, `generateDigest()` in `src/middleware/etag/digest.ts` MUST read the cloned body stream incrementally in `CHUNK_SIZE` (256 KiB) slices — chaining each chunk with the prior digest via `mergeBuffers()` — rather than buffering the full body. `If-None-Match` validation MUST compare entity tags weakly by stripping leading `W/` prefixes (`stripWeak`) or matching `*`.

## Why

- Fixed 256 KiB chunking bounds peak memory usage regardless of response size while remaining compatible with Web Crypto's single-shot `crypto.subtle.digest` API.
- Weak comparison matches RFC 9110 §8.8.3.2 for `If-None-Match` so compressed (`W/"..."`) and uncompressed tags interoperate cleanly.
- Preserving handler-provided `ETag` headers lets routes supply cheap version-based tags while still getting `304 Not Modified` handling.
- Rejected: buffering the whole stream with `arrayBuffer()` before hashing — causes memory spikes on multi-megabyte responses.

## Consequences

- Default SHA-1 chunk-chained digests are deterministic for identical bodies but are not equal to a single-pass SHA-1 hash for bodies exceeding 256 KiB.
- Empty or null body streams return `null` from `generateDigest()`, skipping `ETag` emission.

## Reuse

Use `generateDigest` in `src/middleware/etag/digest.ts` and `stripWeak`/`etagMatches` in `src/middleware/etag/index.ts` for streaming digest checks.
