---
status: superseded
date: 2026-11-29
tags: [architecture]
scope:
  - package.json
exemplars:
  - {path: package.json}
  - {path: src/middleware/etag/index.ts, symbol: etag}
supersedes: []
superseded-by: package-exports-are-esm-only-without-types-versions
---

# Package subpath exports mirror typesVersions and entry-point layout

## Context

Hono publishes 70+ subpath entry points (`hono/cors`, `hono/streaming`, `hono/jwt`, etc.) supporting modern ESM (`exports`), CommonJS (`require`), and legacy TypeScript `moduleResolution: "node"` (`typesVersions`). Missing one map causes broken imports or missing types for downstream consumers.

## Decision

Every new public subpath added under `package.json` `exports` (declaring `types`, `import`, and `require` pointing at `./dist/types/...`, `./dist/...`, and `./dist/cjs/...`) MUST declare a matching entry in `typesVersions["*"]`, and each middleware, helper, or adapter entry point MUST live at `src/<domain>/<name>/index.ts` with a leading `@module` JSDoc block.

## Why

- TypeScript projects on `node10` resolution ignore `exports` and resolve exclusively through `typesVersions`.
- Keeping a uniform `src/<domain>/<name>/index.ts` layout ensures `vp pack` and `publint` emit consistent ESM, CJS, and `.d.ts` trees.
- Rejected: exporting internal helper files without updating `typesVersions` — causes silent type-resolution regressions.

## Consequences

- Adding a new built-in middleware, helper, router, or adapter requires touching both `exports` and `typesVersions["*"]` in `package.json`.

## Reuse

Follow existing entries in `package.json` (e.g., `./etag` in `exports` and `etag` in `typesVersions["*"]`) and include a top-of-file `/** @module ... */` header.
