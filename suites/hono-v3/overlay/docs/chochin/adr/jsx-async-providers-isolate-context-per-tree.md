---
status: accepted
date: 2026-11-29
tags: [jsx]
scope:
  - src/jsx/**
exemplars:
  - {path: src/jsx/context.ts, symbol: createContext}
  - {path: src/jsx/streaming.ts, symbol: renderToReadableStream}
supersedes: []
superseded-by: null
---

# Async JSX providers isolate context values per render tree

## Context

Hono supports async server components and streaming SSR (`renderToReadableStream` / `Suspense`). Multiple requests render concurrently on the same single-threaded JS isolate; if `Context.Provider` mutates a shared global value stack across `await` boundaries, one user's session or locale leaks into another user's HTML response.

## Decision

`Context.Provider` and async JSX rendering under `src/jsx/**` MUST isolate provider values per render tree and per async branch (snapshotting/restoring or keying state by the render-tree context object rather than mutating a shared module-level stack across `await` points).

## Why

- Concurrent SSR requests interleave at every `await`; tree-isolated provider state prevents cross-request data leaks.
- Keying async callbacks by a unique per-tree `context` object (`WeakMap`) also prevents memory leaks once rendering completes.
- Rejected: pushing/popping a single global array around async component execution — breaks immediately under concurrent `Promise.all` or interleaved requests.

## Consequences

- Any new JSX hook, context helper, or streaming renderer in `src/jsx/**` must include a concurrency test verifying two interleaved async renders never observe each other's provider values.

## Reuse

Follow the isolated provider value handling in `src/jsx/context.ts` and per-tree context objects in `src/jsx/streaming.ts`.
