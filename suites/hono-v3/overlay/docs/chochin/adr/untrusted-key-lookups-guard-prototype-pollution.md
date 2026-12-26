---
status: accepted
date: 2026-11-29
tags: [utils, security]
scope:
  - src/utils/**
  - src/router/**
  - src/helper/**
  - src/validator/**
exemplars:
  - {path: src/utils/mime.ts, symbol: getMimeType}
  - {path: src/utils/body.ts, symbol: parseBody}
supersedes: []
superseded-by: null
---

# Untrusted key lookups guard against prototype pollution and inherited properties

## Context

Utilities parsing user-supplied body fields, headers, cookies, query keys, or file extensions routinely index plain JS objects with attacker-controlled strings (`constructor`, `toString`, `__proto__`, `prototype`). Indexing `{}` directly returns inherited `Object.prototype` functions or mutates prototypes.

## Decision

Any utility under `src/utils/` that accumulates or looks up keys derived from untrusted input MUST create accumulator objects with `Object.create(null)`, explicitly skip or reject `__proto__`, `constructor`, and `prototype` keys (including dotted paths like `constructor.prototype`), and check lookups via `Object.hasOwn(map, key)` or strict type guards (`typeof val === 'string'`) instead of truthy `map[key]`.

## Why

- `Object.create(null)` eliminates `Object.prototype` collisions for names like `toString` or `valueOf`.
- Explicitly blocking `constructor` and `prototype` protects nested parsers (`parseBody({ dot: true })`) from prototype pollution.
- Rejected: relying solely on `key in obj` — still returns true for inherited properties on plain objects.

## Consequences

- Tests for untrusted-key utilities must include `toString`, `constructor`, `constructor.prototype`, and `__proto__` inputs.

## Reuse

Follow the `typeof mimeType === 'string'` guard in `src/utils/mime.ts` and the `Object.create(null)` / dangerous-key checks in `src/utils/body.ts`.
