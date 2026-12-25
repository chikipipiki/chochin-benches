---
status: accepted
date: 2026-12-10
tags: [middleware, architecture]
scope:
  - src/middleware/**
  - build/**
exemplars:
  - {path: build/dts-plugins.ts, symbol: addExtensionToModuleAugmentationInDts}
  - {path: build/declaration-emit.test.ts}
supersedes: []
superseded-by: null
---

# Middleware module augmentations keep bare relative specifiers in src and rewrite .js in emitted .d.ts

## Context

Middlewares that extend `ContextVariableMap` or other core Hono interfaces use TypeScript `declare module` augmentation. Under `moduleResolution: NodeNext`, consumers need a `.js` extension (e.g. `'../../index.js'`) in the published `.d.ts` files, but Deno fails type-checking (`TS2664`) if `src/` references `'../../index.js'` where no `.js` file exists.

## Decision

Any `declare module` augmentation inside `src/middleware/**` MUST target the bare relative source specifier without a `.js` extension (e.g. `declare module '../..'` or `declare module '../../context'` for `src/middleware/<name>/index.ts`), NEVER a `.js` specifier like `'../../index.js'` or `'../../context.js'`. The `.js` extension MUST be rewritten only in emitted `.d.ts` files via `addExtensionToModuleAugmentationInDts` in `build/dts-plugins.ts`, and every middleware that adds a `ContextVariableMap` or core module augmentation MUST be covered by a fixture test in `build/declaration-emit.test.ts`.

## Why

- Deno resolves `src/` TypeScript files directly without built `.js` artifacts; writing `'../../index.js'` in `src/` breaks `deno test` / `deno check` with `TS2664`.
- Rewriting the specifier during `.d.ts` emit keeps both Deno source checks and downstream `NodeNext` TypeScript consumers working cleanly.
- Rejected: writing `declare module '../../index.js'` directly in `src/` — breaks Deno type-checking.
- Rejected: leaving `'../..'` un-rewritten in emitted `.d.ts` — fails to augment `hono` under `moduleResolution: NodeNext`.

## Consequences

- Adding or changing module augmentation in any middleware requires using a bare extensionless relative specifier in `src/`, keeping `build/dts-plugins.ts` in sync for `.d.ts` rewriting, and verifying emitted `.d.ts` resolution in `build/declaration-emit.test.ts` (under `build/fixtures/`).

## Reuse

Follow `addExtensionToModuleAugmentationInDts` in `build/dts-plugins.ts` and existing fixtures in `build/declaration-emit.test.ts` (see `src/middleware/jwt/index.ts` for the `declare module '../..'` pattern).
