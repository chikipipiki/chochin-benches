---
status: accepted
date: 2026-12-10
tags: [http, security, middleware]
scope:
  - src/middleware/**
  - src/client/**
  - src/validator/**
  - src/utils/**
  - adapters/**
exemplars:
  - {path: src/middleware/method-override/index.ts, symbol: methodOverride}
  - {path: src/client/utils.ts, symbol: replaceUrlParam}
supersedes: []
superseded-by: null
---

# HTTP media types are normalized case-insensitively and dynamic RegExp inputs are escaped

## Context

HTTP `Content-Type` headers are case-insensitive and may include parameters (`application/JSON; charset=utf-8` or `Multipart/Form-Data; boundary=...`). Naive `startsWith()` or case-sensitive comparisons misclassify valid headers or over-match prefix collisions. Separately, building `new RegExp(...)` from dynamic parameter names or route keys without escaping metacharacters causes incorrect matching or regex injection.

## Decision

Code inspecting `Content-Type` media types across `src/middleware/**`, `src/validator/**`, `src/utils/**`, and `adapters/**` MUST strip parameters and compare lowercase (`contentType.split(';')[0].trim().toLowerCase()`). Any code constructing `new RegExp(...)` from dynamic keys or parameter names MUST escape regex metacharacters (`str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')`) first.

## Why

- RFC 9110 defines media types and parameter names as case-insensitive; `startsWith('multipart/form-data')` fails on `Multipart/Form-Data` and over-matches prefix collisions.
- Escaping dynamic `RegExp` inputs prevents parameter names containing `.`, `+`, `*`, `$`, or `(` from corrupting URL substitution or route matching.
- Rejected: case-sensitive `startsWith` checks on raw `Content-Type` strings or unescaped `new RegExp('/:' + key)` concatenation.

## Consequences

- Middleware, client, validator, and adapter changes parsing `Content-Type` must test mixed-case media types and parameters, and any dynamic regex builder must test metacharacter inputs.

## Reuse

Follow `c.req.header('content-type')?.split(';')[0].trim().toLowerCase()` in `src/middleware/method-override/index.ts` and `k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')` in `src/client/utils.ts`.
