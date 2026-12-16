---
status: accepted
date: 2026-11-29
tags: [client, architecture]
scope:
  - src/client/**
exemplars:
  - {path: src/client/fetch-result-please.ts, symbol: DetailedError}
  - {path: src/client/utils.ts, symbol: parseResponse}
supersedes: []
superseded-by: null
---

# RPC client response helpers throw DetailedError and stay browser-bundleable

## Context

`hono/client` is imported directly into browser frontends (React, Vite, Next.js) alongside server-side RPC callers. Pulling server-only modules into `src/client/` bloats frontend bundles, and throwing plain `Error(res.statusText)` strips HTTP status codes and structured error payloads needed by callers.

## Decision

Response-unwrapping helpers under `src/client/**` MUST throw `DetailedError` from `src/client/fetch-result-please.ts` (preserving `statusCode`, `detail`, and parsed response payload) when `!res.ok`, and `src/client/**` MUST import ONLY from `(root)` types and `src/utils/**` (never `src/middleware/`, `src/adapter/`, `src/router/`, `src/helper/`, or `node:*`).

## Why

- `DetailedError` gives callers structured error handling (`err.statusCode`, `err.detail`) without forcing manual `if (!res.ok)` boilerplate.
- Restricting imports to root types and `src/utils/**` keeps `hono/client` tiny and 100% browser-safe.
- Rejected: importing `HTTPException` or server helpers into `src/client/` — conflates server-throwing exceptions with client fetch errors.

## Consequences

- New client response helpers (e.g., streaming/NDJSON/text parsers) must reuse `DetailedError` on non-`ok` HTTP responses.

## Reuse

Import `DetailedError` and `fetchRP` from `src/client/fetch-result-please.ts` and follow `parseResponse` in `src/client/utils.ts`.
