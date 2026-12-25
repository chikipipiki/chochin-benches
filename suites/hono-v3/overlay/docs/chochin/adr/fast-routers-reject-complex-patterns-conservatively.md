---
status: accepted
date: 2026-12-10
tags: [router, architecture]
scope:
  - src/router/reg-exp-router/**
  - src/router/pattern-router/**
exemplars:
  - {path: src/router/pattern-router/router.ts, symbol: PatternRouter}
  - {path: src/router/reg-exp-router/node.ts, symbol: Node}
  - {path: src/router/smart-router/router.ts, symbol: SmartRouter}
supersedes: []
superseded-by: null
---

# Fast routers reject ambiguous regex syntax conservatively and rely on SmartRouter fallback

## Context

`RegExpRouter` and `PatternRouter` merge route regex parameters into combined regular expressions for fast dispatch, while `SmartRouter` transparently falls back to `TrieRouter` whenever a fast router throws `UnsupportedPathError`. Implementing a full JavaScript regex grammar parser (tracking nested character classes, Unicode escapes, or edge-case token states) inside fast routers bloats bundle size and introduces subtle parser bugs for rare patterns.

## Decision

When validating route regex parameter constraints in `RegExpRouter` and `PatternRouter`, prefer simple, conservative token checks that throw `new UnsupportedPathError(path)` on any unescaped occurrence of an unsupported construct (even if it might appear inside a character class `[...]` or ambiguous syntactic context) rather than attempting full regex-AST parsing — as long as genuinely common escaped literals and supported standard constructs remain accepted.

## Why

- `SmartRouter` catches `UnsupportedPathError` and delegates cleanly to `TrieRouter`, so a false-positive rejection on an exotic regex parameter is always safe and lossless.
- Avoiding stateful character-class or grammar parsing keeps `hono/tiny` and `hono/quick` bundles minimal and prevents parser-differential bypasses.
- Rejected: tracking full regex character-class grammar inside `PatternRouter` / `RegExpRouter` — adds complexity and code size to accept rare edge cases that `TrieRouter` already handles cleanly.

## Consequences

- Pattern guards in `RegExpRouter` and `PatternRouter` stay small, linear-time, and conservative (e.g., matching unescaped syntax tokens directly without full `[...]` parsing), while preserving explicitly supported standard forms.

## Reuse

Follow the compact `UnsupportedPathError(path)` checks in `src/router/pattern-router/router.ts` and `src/router/reg-exp-router/node.ts`, letting `src/router/smart-router/router.ts` handle fallback to `TrieRouter`.
