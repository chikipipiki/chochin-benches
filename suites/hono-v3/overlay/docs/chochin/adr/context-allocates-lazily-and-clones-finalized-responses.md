---
status: accepted
date: 2026-11-29
tags: [architecture, http]
scope:
  - src/context.ts
exemplars:
  - {path: src/context.ts, symbol: Context}
supersedes: []
superseded-by: null
---

# Context lazily allocates request/response state and clones finalized Responses before header edits

## Context

`Context` is instantiated on every HTTP request, including trivial health checks and proxy pass-throughs that return an immutable `Response` from `fetch()`. Eagerly allocating `HonoRequest`, `Map`, and `Headers` objects wastes CPU and GC pressure on every request, while mutating `headers` on an immutable upstream `Response` throws `TypeError` in edge runtimes.

## Decision

`Context` in `src/context.ts` MUST lazily instantiate `#req`, `#var`, `#preparedHeaders`, and `#res` only on first access (and `c.text()` MUST take the direct `new Response(text)` fast path when no prepared headers, status, args, or finalized state exist). Assigning `c.res` when `this.#res` already exists MUST clone the incoming response and merge prior headers without overwriting `content-type`, preserving multiple `set-cookie` headers via `getSetCookie()`. Calling `c.header()` after `this.finalized` MUST clone `this.#res` when `!bodyUsed` before mutating headers.

## Why

- Lazy private fields keep per-request allocation minimal when handlers do not use `c.var`, custom headers, or `HonoRequest`.
- Cloning `this.#res` in `c.header()` makes post-`next()` header mutations work uniformly on immutable `fetch()` responses across Cloudflare Workers, Deno, and Bun.
- Using `getSetCookie()` avoids collapsing multiple `Set-Cookie` headers into a comma-joined string when replacing `c.res`.
- Rejected: allocating `new Headers()` and `new Map()` in the `Context` constructor — measurably slows benchmark and edge hot paths.

## Consequences

- Reading `c.res` before a handler returns materializes a `Response` and marks future `c.res = ...` assignments as header-merging replacements.
- `c.header()` cannot clone a response whose body has already been consumed (`bodyUsed === true`); headers must be finalized before draining a body.

## Reuse

Follow the lazy `#preparedHeaders`, `set res`, and `get header` patterns in `src/context.ts`.
