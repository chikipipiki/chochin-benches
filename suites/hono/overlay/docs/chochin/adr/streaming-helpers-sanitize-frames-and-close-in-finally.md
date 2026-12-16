---
status: accepted
date: 2026-11-29
tags: [helper, security]
scope:
  - src/helper/streaming/**
  - src/utils/stream.ts
exemplars:
  - {path: src/helper/streaming/sse.ts, symbol: streamSSE}
  - {path: src/utils/stream.ts, symbol: StreamingApi}
supersedes: []
superseded-by: null
---

# Streaming helpers sanitize frame metadata, close in finally, and stash Context in WeakMap

## Context

Streaming helpers (`stream`, `streamText`, `streamSSE`, and future line/event streams) write framed data over long-lived `TransformStream` responses. Unsanitized CR/LF in metadata injects forged frames, missing `finally` cleanup leaks open HTTP connections, and strong references to `Context` leak memory on runtimes like Bun.

## Decision

Streaming helpers under `src/helper/streaming/**` MUST extend or wrap `StreamingApi` from `src/utils/stream.ts`, reject CR/LF (`[\r\n]`) in single-line frame metadata fields (throwing `Error` before writing), support both synchronous and asynchronous `onError` callbacks (`(e: Error, stream) => void | Promise<void>`), ALWAYS call `stream.close()` in a `finally` block, and hold any required `Context` reference in a `WeakMap<ReadableStream, Context>` rather than a strong `Map`.

## Why

- Rejecting `[\r\n]` in `event`, `id`, `retry`, or frame headers stops SSE/line-protocol frame smuggling.
- `finally { stream.close() }` guarantees clients receive EOF even when callbacks or `onError` throw.
- `WeakMap` prevents Bun from destroying `Context` mid-stream without retaining closed streams forever.
- Rejected: requiring `onError` to return a `Promise` or ignoring sync throws — breaks simple error loggers.

## Consequences

- Every streaming helper must test CR/LF rejection, sync + async `onError`, and guaranteed stream closure on thrown errors.

## Reuse

Extend `StreamingApi` from `src/utils/stream.ts` and mirror `SSEStreamingApi`, `run()`, and `contextStash` in `src/helper/streaming/sse.ts`.
