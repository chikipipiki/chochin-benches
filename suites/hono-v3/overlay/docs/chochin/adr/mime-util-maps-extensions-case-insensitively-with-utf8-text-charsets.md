---
status: accepted
date: 2026-11-29
tags: [utils, http]
scope:
  - src/utils/mime.ts
exemplars:
  - {path: src/utils/mime.ts, symbol: getMimeType}
  - {path: src/utils/mime.ts, symbol: getExtension}
  - {path: src/utils/mime.ts, symbol: mimes}
supersedes: []
superseded-by: null
---

# MIME utility uses a curated zero-dependency table with UTF-8 charsets on textual types

## Context

`serveStatic`, `Context` header typing (`BaseMime`), and SSG need fast, zero-dependency mapping between file extensions and HTTP `Content-Type` values. Pulling in full IANA MIME databases bloats edge bundles by tens of kilobytes, while omitting `; charset=utf-8` on text/JS/HTML/SVG files causes browser mojibake and appending charsets to binary types or `application/json` breaks strict clients.

## Decision

`src/utils/mime.ts` MUST maintain a single curated `const _baseMimes` map (exported as `mimes` and driving the `BaseMime` union type) covering common web assets: textual, HTML, CSS, JavaScript (`js`, `mjs`), XML, XHTML, and SVG entries MUST include `; charset=utf-8`, whereas binary formats and `application/json` MUST omit a `charset` parameter. `getMimeType(filename, mimes?)` MUST match only the trailing alphanumeric extension (`/\.([a-zA-Z0-9]+?)$/`), lowercase it, accept an optional caller override map, and return `undefined` when no string entry matches. `getExtension(mimeType)` MUST strip parameters from `;` onward and lowercase the essence before reverse-searching `mimes`.

## Why

- Deriving `BaseMime` directly from `_baseMimes` keeps TypeScript `Content-Type` autocomplete and runtime MIME resolution in lockstep with zero runtime dependencies.
- Accepting an optional `mimes` table in `getMimeType()` lets `serveStatic({ mimes })` support niche formats without inflating Hono's core bundle.
- Stripping `;...` parameters in `getExtension()` ensures inputs like `text/html; charset=UTF-8` and `text/html` both resolve cleanly to `htm`/`html`.
- Rejected: bundling a full `mime-db` dataset — adds tens of kilobytes to `hono/serve-static` and `hono/ssg` for extensions rarely served on the web.

## Consequences

- Adding a new default extension to `_baseMimes` also expands `BaseMime`; textual types must explicitly include `; charset=utf-8` and preserve consistent parameter formatting.

## Reuse

Use `getMimeType`, `getExtension`, `mimes`, and `BaseMime` from `src/utils/mime.ts` rather than maintaining duplicate extension maps in middlewares or helpers.
