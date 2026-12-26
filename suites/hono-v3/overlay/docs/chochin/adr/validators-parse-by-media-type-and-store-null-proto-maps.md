---
status: accepted
date: 2026-11-29
tags: [client, security, http]
scope:
  - src/validator/**
exemplars:
  - {path: src/validator/validator.ts, symbol: validator}
  - {path: src/validator/utils.ts, symbol: InferInput}
supersedes: []
superseded-by: null
---

# Validators match media type without parameters, cache FormData, and use null-prototype maps

## Context

`validator()` extracts `json`, `form`, `query`, `param`, `header`, and `cookie` targets before handing values to schema libraries (Zod, Valibot, etc.). Disagreeing with `parseBody()` on `Content-Type` parameters (`charset=utf-8`), double-reading request streams, or accumulating untrusted form keys into `{}` opens bypasses and prototype pollution.

## Decision

Validators under `src/validator/**` MUST: (1) dispatch body parsing by stripped lowercase media type (`contentType.split(';')[0].trim().toLowerCase()`) so `validator()` and `parseBody()` never disagree, (2) cache parsed `FormData` on `c.req.bodyCache.formData` via `bufferToFormData`, (3) accumulate untrusted form/key-value targets into `Object.create(null)` using `Object.hasOwn`, and (4) throw `HTTPException(400, { message })` on malformed JSON or `FormData` bodies.

## Why

- Matching media type identically to `parseBody()` prevents content-type smuggling where validation skips a body that the handler later parses.
- Caching `bodyCache.formData` avoids `Body already used` errors when multiple validators or handlers read form data.
- `Object.create(null)` + `Object.hasOwn` shields validated form objects from `__proto__`/`toString` collisions.
- Rejected: checking `contentType.startsWith('application/json')` — misses `+json` vendor types (`application/problem+json`) and case variations.

## Consequences

- Any new validation target added to `src/validator/**` must follow null-prototype accumulation and throw `HTTPException(400)` on parse errors.

## Reuse

Follow `getMediaType`, `bufferToFormData`, `Object.create(null)`, and `HTTPException(400)` in `src/validator/validator.ts`.
