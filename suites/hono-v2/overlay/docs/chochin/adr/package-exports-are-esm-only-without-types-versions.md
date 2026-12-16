---
status: accepted
date: 2026-12-10
tags: [architecture]
scope:
  - package.json
  - jsr.json
exemplars:
  - {path: package.json}
  - {path: src/middleware/etag/index.ts, symbol: etag}
supersedes: [package-subpath-exports-mirror-types-versions]
superseded-by: null
---

# Package exports are ESM-only without CJS or typesVersions

## Context

Hono v5 dropped CommonJS support (`#5114`) and removed `typesVersions` from `package.json` (`#5519`). Maintaining legacy `require` entries and `typesVersions["*"]` mirrors became dead weight once consumers resolved types exclusively through standard ESM `exports`.

## Decision

Every public subpath added under `package.json` `exports` MUST declare an ESM-only entry (`types` and `default` pointing at `./dist/...`) and mirror the subpath in `jsr.json` when published to JSR. Do NOT add `require` conditions or `typesVersions` to `package.json`. Each middleware, helper, or domain entry point MUST live at `src/<domain>/<name>/index.ts` with a leading `@module` JSDoc block.

## Why

- Dropping CJS and `typesVersions` eliminates dual-package hazard and removes 200+ lines of error-prone duplicate manifest mappings.
- Keeping `src/<domain>/<name>/index.ts` uniform ensures `vp pack` and `publint` emit consistent ESM and `.d.ts` trees.
- Rejected: keeping `typesVersions` for legacy `node10` TypeScript resolution — v5 targets modern ESM tooling.

## Consequences

- Adding a new built-in middleware, helper, router, or handler subpath requires updating `package.json` `exports` and `jsr.json`, without touching `typesVersions`.

## Reuse

Follow existing entries in `package.json` (`exports`) and `jsr.json`, and include a top-of-file `/** @module ... */` header as in `src/middleware/etag/index.ts`.
