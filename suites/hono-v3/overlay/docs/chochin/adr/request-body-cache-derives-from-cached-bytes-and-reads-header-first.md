---
status: accepted
date: 2026-12-10
tags: [http, architecture]
scope:
  - src/request.ts
  - src/validator/**
  - src/middleware/**
exemplars:
  - {path: src/request.ts, symbol: HonoRequest}
supersedes: []
superseded-by: null
---

# Request body cache derives representations from cached bytes and reads headers before consuming raw body

## Context

`HonoRequest` supports multiple reads of a request body across middlewares and handlers (`text()`, `arrayBuffer()`, `blob()`, `formData()`, `json()`). Consuming `raw` multiple times fails with `Body already used`, caching parsed JSON objects shares mutable references across callers, and Bun lazily generates multipart `Content-Type` boundaries only before `raw.arrayBuffer()` is consumed.

## Decision

Request body caching in `src/request.ts` (and middlewares/validators interacting with `c.req.bodyCache`) MUST: (1) check whether the requested representation is already cached before deriving from raw bytes (avoiding unhandled rejections when another slot like `formData` was already populated), (2) read `Content-Type` headers *before* consuming `raw.arrayBuffer()` when rebuilding a `Response` for derived representations, and (3) never cache mutable parsed JSON objects in `bodyCache` (parse fresh JSON objects from cached text so callers cannot mutate each other's state).

## Why

- Reading `Content-Type` before `raw.arrayBuffer()` avoids Bun's lazy multipart boundary mismatch (`incorrect MIME type/boundary`).
- Checking the requested cache slot first avoids firing an unhandled rejected `raw.arrayBuffer()` promise when middleware already populated `bodyCache.formData`.
- Parsing fresh JSON from cached text guarantees independent objects for every `c.req.json()` caller.
- Rejected: storing parsed JSON objects directly in `bodyCache.json` — mutations in middleware leak into downstream handlers.

## Consequences

- Code touching `c.req.bodyCache` must never rely on a `json` slot and must preserve header-first reads before consuming raw request bodies.

## Reuse

Follow `#cachedBody` and `bodyCache` handling in `src/request.ts`.
