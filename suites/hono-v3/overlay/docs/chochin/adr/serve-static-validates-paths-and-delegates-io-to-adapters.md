---
status: accepted
date: 2026-11-29
tags: [middleware, security]
scope:
  - src/middleware/serve-static/**
exemplars:
  - {path: src/middleware/serve-static/index.ts, symbol: serveStatic}
  - {path: src/middleware/serve-static/path.ts, symbol: defaultJoin}
supersedes: []
superseded-by: null
---

# Serve-static enforces HTTP path guards in core while delegating storage I/O to adapters

## Context

Static assets live on local filesystems in Bun/Deno/Node, KV namespaces in Cloudflare Workers, and custom stores in other runtimes. Duplicating traversal validation, MIME detection, directory index lookup, and precompressed sidecar negotiation across every adapter leads to inconsistent security checks and duplicated HTTP logic.

## Decision

Core `serveStatic()` in `src/middleware/serve-static/index.ts` MUST remain runtime-agnostic, accepting adapter-provided `getContent`, `isDir`, and `join` callbacks (defaulting to POSIX-only `defaultJoin` in `src/middleware/serve-static/path.ts`). It MUST skip already-finalized contexts and non-`GET`/`HEAD` methods. When deriving a filename from `c.req.path`, it MUST decode via `tryDecodeURI`, reject any `%` character unless `allowPercentInPath` is enabled and decoded output matches strict `%25`-only decoding, and reject `.` / `..` segments, double slashes, or backslashes before applying `rewriteRequestPath` and joining `root`. When `isDir(path)` is true, it MUST append `index.html`. When `precompressed` is enabled and the resolved MIME type is missing or matches `COMPRESSIBLE_CONTENT_TYPE_REGEX`, it MUST probe sidecars in `.br`, `.zst`, `.gz` order against `Accept-Encoding` (`q > 0`) and append `Vary: Accept-Encoding`.

## Why

- Centralizing traversal rejection and percent-encoding checks in core `serveStatic` guarantees every runtime adapter enforces the same security boundary.
- Injecting `getContent`, `isDir`, and OS-specific `join` keeps `src/middleware/serve-static/` free of `node:fs` / `node:path` imports.
- Preferring `.br` > `.zst` > `.gz` only on compressible MIME types avoids serving double-compressed artifacts or wasting lookups on images/archives.
- Rejected: letting `defaultJoin` handle Windows drive letters or backslashes — OS-specific path normalization belongs in runtime adapters.

## Consequences

- Users must import `serveStatic` from their runtime adapter (`@hono/bun`, `@hono/deno`, `@hono/cloudflare-workers`, etc.) rather than invoking core `hono/serve-static` directly without `getContent`.

## Reuse

Wrap `serveStatic` from `src/middleware/serve-static/index.ts` in runtime adapters by supplying `getContent`, `isDir`, and platform `join`.
