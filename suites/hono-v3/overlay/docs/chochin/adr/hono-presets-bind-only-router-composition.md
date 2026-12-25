---
status: accepted
date: 2026-11-29
tags: [router, architecture]
scope:
  - src/hono.ts
  - src/preset/**
exemplars:
  - {path: src/hono.ts, symbol: Hono}
  - {path: src/preset/tiny.ts, symbol: Hono}
  - {path: src/preset/quick.ts, symbol: Hono}
supersedes: []
superseded-by: null
---

# Hono presets subclass HonoBase solely to bind a router strategy

## Context

Hono targets environments with conflicting priorities: long-lived servers benefit from compiled `RegExpRouter` matching, ultra-small edge bundles minimize code size with `PatternRouter`, and short-lived serverless cold starts favor `LinearRouter` with zero compilation cost. Duplicating application logic across entry points would cause subtle behavioral drift.

## Decision

`HonoBase` in `src/hono-base.ts` MUST remain router-less, and each entry preset (`src/hono.ts`, `src/preset/tiny.ts`, `src/preset/quick.ts`) MUST subclass `HonoBase` solely to bind `this.router` in its constructor: default `Hono` binds `options.router ?? new SmartRouter({ routers: [new RegExpRouter(), new TrieRouter()] })`, `hono/tiny` binds `new PatternRouter()`, and `hono/quick` binds `new SmartRouter({ routers: [new LinearRouter(), new TrieRouter()] })`. Presets MUST NOT add runtime methods or override dispatch behavior.

## Why

- Isolating router selection in 20-line preset subclasses guarantees every preset shares identical routing, error handling, and middleware semantics from `HonoBase`.
- Importing `hono/tiny` tree-shakes `RegExpRouter`, `TrieRouter`, and `SmartRouter` completely out of the bundle.
- Pairing `LinearRouter` with `TrieRouter` inside `SmartRouter` in `hono/quick` preserves full pattern support while avoiding upfront regex compilation on cold starts.
- Rejected: selecting presets via runtime flags on one `Hono` class — prevents bundlers from dead-code-eliminating unused routers.

## Consequences

- Any new application-level API belongs in `HonoBase` (`src/hono-base.ts`), never in individual preset files.
- `hono/tiny` and `hono/quick` intentionally lock their preset router choice in the constructor rather than pulling in the default `RegExpRouter`.

## Reuse

Mirror `src/hono.ts`, `src/preset/tiny.ts`, and `src/preset/quick.ts` if introducing a new router preset.
