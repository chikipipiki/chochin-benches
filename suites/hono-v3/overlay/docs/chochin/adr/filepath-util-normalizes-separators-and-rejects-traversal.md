---
status: accepted
date: 2026-11-29
tags: [utils, security]
scope:
  - src/utils/filepath.ts
exemplars:
  - {path: src/utils/filepath.ts, symbol: getFilePath}
  - {path: src/utils/filepath.ts, symbol: getFilePathWithoutDefaultDocument}
supersedes: []
superseded-by: null
---

# Filepath utility normalizes separators, appends default documents, and rejects traversal or root escape

## Context

Adapters and static helpers translate URL pathnames into relative asset keys (for KV manifests, static buckets, and file lookups) across POSIX and Windows-style inputs. Allowing `..` segments or letting a crafted filename resolve to an absolute leading `/` under a relative `root` causes directory traversal or root escape bugs.

## Decision

`src/utils/filepath.ts` MUST provide pure, OS-independent path normalization with zero `node:path` imports: `getFilePath()` MUST append `defaultDocument` (default `'index.html'`) when `filename` ends with `/` or lacks a file extension (`!/\.[a-zA-Z0-9_-]+$/`) and delegate to `getFilePathWithoutDefaultDocument()`. `getFilePathWithoutDefaultDocument()` MUST reject any `..` segment (`/(?:^|[\/\\])\.\.(?:$|[\/\\])/`) by returning `undefined`, strip a leading `./` or `/` from `filename`, normalize all `\` separators to `/`, join with `root` (trimming trailing `/` from `root` and leading `./` or `/` from the joined result), and return `undefined` if `root` is relative (`root[0] !== '/'`) yet the resulting path begins with `/` (`path[0] === '/'`).

## Why

- Returning `undefined` on `..` traversal or relative-root escape forces callers to treat invalid paths as not-found instead of silently reading outside `root`.
- Normalizing `\` to `/` before checking and joining prevents Windows-style backslash traversal tricks on POSIX stores.
- Rejecting `root[0] !== '/' && path[0] === '/'` closes double-slash payloads (e.g., `//etc/passwd` when `root` is empty or relative) that would survive a single leading-slash strip.
- Rejected: using `new URL()` or `node:path.resolve()` — `URL` percent-encodes characters inconsistently for asset keys, and `node:path` violates `src/utils/` Web Standards portability.

## Consequences

- Callers of `getFilePath` and `getFilePathWithoutDefaultDocument` must always check for `undefined` before performing any I/O or manifest lookup.

## Reuse

Use `getFilePath` and `getFilePathWithoutDefaultDocument` from `src/utils/filepath.ts` whenever mapping URL paths to normalized relative asset paths.
