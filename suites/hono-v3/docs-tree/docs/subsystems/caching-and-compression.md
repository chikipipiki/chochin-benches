# Caching, Compression, and Request Context Storage (`src/middleware/`)

Performance-oriented response middlewares—`hono/etag`, `hono/compress`, and `hono/cache`—operate directly on Web Standard `Response` bodies, HTTP validators (`ETag`, `If-None-Match`), content negotiation (`Accept-Encoding`, `Vary`), and the Web Cache API (`globalThis.caches`). Because all three mutate or cache representations after `await next()`, understanding their exact streaming mechanics, RFC 9110 header interactions, and registration order prevents subtle bugs such as OOM spikes, broken `304 Not Modified` responses, and cross-user cache poisoning.

This guide also covers `hono/context-storage`, Hono's opt-in `AsyncLocalStorage` middleware for propagating request `Context` into deep service layers without violating Hono's Web Standards boundary.

---

## ETag Middleware (`src/middleware/etag/`)

`etag()` (`src/middleware/etag/index.ts` and `src/middleware/etag/digest.ts`) computes deterministic entity tags for successful responses and converts matching conditional requests into `304 Not Modified` responses.

### Eligibility and Handler-Supplied Tags

After `await next()`, `etag()` evaluates four preconditions before hashing anything:

1. **Method filter:** Runs only on `GET`, `HEAD`, and `QUERY` requests. Unsafe or non-retrieval methods (`POST`, `PUT`, `DELETE`, `PATCH`) pass through untouched.
2. **Status filter:** Runs only when `c.res.ok` is `true` (and skips bodiless statuses such as `204 No Content`).
3. **Preserve handler-supplied `ETag`:** If the route handler already set an `ETag` header (for example, a cheap database revision tag like `"v42"`), `etag()` **reuses it without reading or cloning the response body**, while still performing `If-None-Match` validation and `304` conversion.
4. **Web Crypto fail-open:** If `crypto.subtle` is unavailable in the runtime and no custom `generateDigest` callback was passed, `etag()` fails open and returns the response unchanged instead of crashing.

### Incremental 256 KiB Chunk-Chained Hashing (`generateDigest`)

Calling `await res.arrayBuffer()` to hash a response buffers the entire payload into RAM—an OOM hazard for multi-megabyte downloads in edge isolates with 128 MB memory caps. Conversely, Web Crypto's `crypto.subtle.digest()` only accepts a single buffer per call (it has no streaming `.update()` API).

`generateDigest()` in `src/middleware/etag/digest.ts` bridges this gap with bounded memory:

```text
  c.res.clone().body (ReadableStream)
        │
        ├─► Read incrementally into fixed `CHUNK_SIZE` (256 KiB) slices
        │
        ├─► Slice 1 (<= 256 KiB) ──► digest_1 = SHA-1(slice_1)
        ├─► Slice 2 (<= 256 KiB) ──► mergeBuffers(digest_1, slice_2) ──► digest_2 = SHA-1(...)
        ├─► Slice N (<= 256 KiB) ──► mergeBuffers(digest_{N-1}, slice_N) ──► finalDigest
        │
        └─► Empty or null body stream? -> returns `null` (skips ETag emission!)
```

Two practical consequences follow from this design:
- Peak hashing memory stays bounded to ~256 KiB regardless of whether the response is 100 KB or 50 MB.
- Default SHA-1 chunk-chained digests are 100% deterministic for identical bodies, but for bodies exceeding 256 KiB they are **not** equal to a single-pass SHA-1 hash of the concatenated file. If external clients compare `ETag` against an out-of-band SHA-1/SHA-256 checksum, supply a custom `generateDigest` option or emit the `ETag` header directly from the route handler.

### Weak `If-None-Match` Comparison and `304 Not Modified`

Per RFC 9110 §8.8.3.2, `If-None-Match` uses **weak comparison**, allowing compressed (`W/"abc"`) and uncompressed (`"abc"`) validators to interoperate cleanly:

- `etagMatches()` parses comma-separated entity tags in `If-None-Match`, matches `*` immediately, and compares candidate tags after stripping leading `W/` prefixes via `stripWeak()`.
- On a match:
  1. Cancels the discarded response stream (`await c.res.body?.cancel()`) so underlying buffers/sockets release immediately.
  2. Builds a `304 Not Modified` response with a `null` body, retaining **only** RFC 9110's `RETAINED_304_HEADERS` (`cache-control`, `content-location`, `date`, `etag`, `expires`, `vary`) plus any additional headers explicitly requested via `retainedHeaders`.
- On `HEAD` requests without a `304` match, `etag()` attaches the computed `ETag` header while leaving the body `null`.

```ts
import { etag } from 'hono/etag'

app.use(
  '/catalog/*',
  etag({
    weak: false, // default: strong tags unless weakened downstream by compress()
    retainedHeaders: ['x-catalog-version'],
  })
)
```

---

## Compress Middleware (`src/middleware/compress/`)

`compress()` (`src/middleware/compress/index.ts`) compresses eligible HTTP responses using purely Web Standard `CompressionStream` (`gzip` and `deflate`), with zero `node:zlib` imports so it runs identically on Cloudflare Workers, Deno, Bun, Fastly, and Node.js.

### Eligibility Checks (`shouldTransform`)

After `await next()`, `compress()` skips transformation whenever any of the following hold:

| Condition | Reason Skipped |
|---|---|
| `ctx.res.status === 206` | `206 Partial Content` byte ranges (`Content-Range`) refer to uncompressed offsets; compressing corrupts range reassembly |
| `Content-Encoding` already set | Avoids double-compressing precompressed assets (e.g., from `serveStatic({ precompressed: true })`) |
| `Transfer-Encoding` already set | Avoids conflicting framing headers |
| Known `Content-Length < threshold` (default `1024` bytes) | Small payloads often grow larger after gzip headers and waste CPU |
| `Content-Type` fails `contentTypeFilter` (default `COMPRESSIBLE_CONTENT_TYPE_REGEX`) | Binary formats (`image/png`, `video/mp4`, `application/zip`) are already compressed |
| `Cache-Control` includes `no-transform` | Honors RFC 9111 intermediary transformation opt-out |

> **Streaming threshold note:** Streaming responses that omit `Content-Length` bypass the numeric `threshold` check and are compressed whenever their `Content-Type` matches `contentTypeFilter`.

### `Vary: Accept-Encoding`, Negotiation, and ETag Weakening

Once a response passes `shouldTransform`, `compress()` executes a strict sequence designed around RFC 9110 §12.5.5 and §8.8.3:

```text
  Eligible Response (passed shouldTransform)
        │
        ├─► 1. Append `Vary: Accept-Encoding` FIRST (unless Vary is `*` or already includes it)
        │       * MUST happen BEFORE checking `Accept-Encoding`! Serving uncompressed
        │         identity when `Accept-Encoding` is missing is still a negotiated variant.
        │
        ├─► 2. Negotiate `Accept-Encoding` via `selectEncoding()`
        │       • Selects highest `q > 0` supported encoding
        │       • Ties prioritize `gzip` over `deflate`
        │       • If none acceptable -> return identity response (already carrying Vary!)
        │
        ├─► 3. Transform response headers & body:
        │       • Pipe `ctx.res.body` through `new CompressionStream(encoding)`
        │         (leave body `null` on `HEAD` requests!)
        │       • Delete `Content-Length` (compressed byte count differs from original)
        │       • Set `Content-Encoding: <encoding>`
        │       • If a strong `ETag` (`"..."`) is present -> weaken to `W/"..."`
        └─► Assign updated `ctx.res`
```

**Why strong `ETag` headers MUST be weakened on compression:** A strong ETag promises byte-for-byte identity across responses. Because gzip-compressed bytes differ from the original uncompressed representation, keeping `"abc123"` would violate RFC 9110 and break byte-range requests (`If-Range`). Prefixing with `W/` (`W/"abc123"`) accurately marks semantic equivalence while still matching weak `If-None-Match` checks in `etag()`.

---

## Cache Middleware (`src/middleware/cache/`)

`cache()` (`src/middleware/cache/index.ts`) integrates with the Web Standard Cache API (`globalThis.caches`, available on Cloudflare Workers, Deno, and Service Workers) while preventing cross-variant cache poisoning and private data leaks.

### Startup Guards and Graceful Fallback

- **Absent `globalThis.caches`:** On runtimes without the Cache API (such as Node.js or local Vitest runs without a cache shim), `cache()` degrades automatically to a pass-through no-op rather than crashing at boot. This lets cross-runtime apps share a single middleware stack between local dev and edge production.
- **Rejecting `vary: '*'` at setup:** Passing `'*'` inside `options.vary` throws a synchronous `Error` during middleware initialization because `Vary: *` is uncacheable by definition and cannot be keyed deterministically.

### Request-Time Bypass Rules (`shouldSkipCache`)

Before touching the cache store, `cache()` bypasses lookup and storage for:
1. Any HTTP method other than `GET` and `QUERY`.
2. Any request carrying an `Authorization` header (prevents leaking authenticated responses into shared cache entries).
3. `QUERY` requests whose body exceeds `maxQueryBodySize` (default `64 KiB`) or when Web Crypto (`crypto.subtle`) is absent.
   - **Stream deadlock avoidance:** When an oversized `QUERY` body clone is detected while reading, `cache()` cancels the cloned reader without awaiting it (`void reader.cancel().catch(() => {})`). Awaiting cancellation on one branch of a tee'd `ReadableStream` can deadlock against the unconsumed original branch.

### Synthetic Cache Keys (`/.hono/cache`)

Web Cache API stores key entries by request URL and often ignore `Vary` headers or `QUERY` request bodies natively. `createCacheKey()` solves this by constructing a deterministic synthetic cache URL under `/.hono/cache` that encodes:

- The base cache key (request URL or custom `keyGenerator` output)
- The HTTP method (`GET` vs `QUERY`) so `GET /search` and `QUERY /search` never collide
- Every configured `options.vary` header name/value pair from the incoming request
- For `QUERY` requests, a SHA-256 digest (`createQueryDigest`) over the request's representation metadata (`Content-Type`, `Content-Encoding`, `Content-Language`) plus the normalized body bytes

### Post-`next()` Response Storage Guards

On a cache miss, `cache()` runs `await next()` and refuses to store the response if **any** of these safety checks fail:

- `c.res.status` is not in `cacheableStatusCodes` (defaults to `[200]`)
- Response contains a `Set-Cookie` header (never cache session/cookie-issuing responses!)
- Response `Cache-Control` includes `private`, `no-store`, or `no-cache`
- Response `Vary` header contains any header name **not** listed in `options.vary` (prevents cross-variant cache poisoning where a route varies on `Accept-Language` but `cache()` was only configured to key on `Accept-Encoding`)

When all checks pass, `cache()` stores `c.res.clone()`:
- By default (`wait: false`), writes asynchronously via `c.executionCtx.waitUntil(cache.put(...))` so edge responses stream to the client immediately without waiting for cache I/O.
- On runtimes without `c.executionCtx.waitUntil` (such as Deno), pass **`wait: true`** so `cache()` awaits `cache.put(...)` inline.

```ts
import { cache } from 'hono/cache'

app.get(
  '/articles/*',
  cache({
    cacheName: 'articles-v1',
    cacheControl: 'public, max-age=300',
    vary: ['Accept-Encoding', 'Accept-Language'],
    wait: false, // set to `true` on Deno or runtimes without ExecutionContext
  })
)
```

---

## Middleware Ordering Guide: `cache`, `compress`, and `etag`

When combining `cache()`, `compress()`, and `etag()` on the same routes, their relative onion order directly determines CPU cost, `ETag` strength, and `Vary` consistency.

### Recommended Order (Outer → Inner)

```text
  1. cache({ vary: ['Accept-Encoding', ...] })   (outermost)
       │  • Cache HIT short-circuits before compress, etag, and handler!
       │  • Stores already-compressed + ETag-bearing responses per Accept-Encoding
       ▼
  2. compress()                                  (middle)
       │  • Runs AFTER etag() unwinds
       │  • Sees 304 Not Modified from etag() -> skips compression!
       │  • Sees 200 OK with strong ETag -> compresses body, weakens ETag to W/"...",
       │    deletes Content-Length, appends Vary: Accept-Encoding
       ▼
  3. etag()                                      (innermost, closest to handler)
       │  • Hashes the uncompressed handler output (deterministic across encodings)
       │  • Matches weak If-None-Match: W/"..." -> converts to 304 immediately
       ▼
  4. Route Handler
```

### Interaction Matrix

| Scenario | Behavior Under `cache -> compress -> etag -> handler` |
|---|---|
| First `GET` (`Accept-Encoding: gzip`) | `etag` hashes body → sets `"abc"`; `compress` gzips body, sets `Vary: Accept-Encoding`, weakens ETag to `W/"abc"`; `cache` stores `200` under synthetic key encoding `Accept-Encoding=gzip` |
| Second `GET` (`Accept-Encoding: gzip`) | `cache` serves cached gzipped `200` immediately; `compress`, `etag`, and handler do zero work |
| Conditional `GET` (`If-None-Match: W/"abc"`) on cache miss | `etag` computes `"abc"`, matches weakly via `stripWeak`, cancels body, returns `304` retaining `RETAINED_304_HEADERS`; `compress` skips `304`; `cache` skips storing `304` (`cacheableStatusCodes: [200]`) |
| `HEAD` request | `cache` skips (`GET`/`QUERY` only); `etag` sets `ETag` with `null` body; `compress` sets `Vary`/`Content-Encoding`/`W/"..."` with `null` body |
| `204 No Content` response | `etag` skips (empty/null body); `compress` skips; `cache` skips (not in `cacheableStatusCodes`) |
| Route sets `Vary: Accept-Language` not in `cache({ vary })` | `cache` refuses to store the response rather than poisoning other locales |

> **Why `compress` belongs outside `etag`:** If `etag` ran *outside* `compress`, `etag` would hash the already-compressed stream—meaning the same logical payload would receive different ETags for `gzip`, `deflate`, and `identity`, and `compress` would still burn CPU compressing the entire body on conditional requests before `etag` could return `304`. Putting `compress` outside `etag` avoids both penalties.

---

## Context Storage Middleware (`src/middleware/context-storage/`)

Occasionally, deeply nested domain services, database repositories, or structured loggers need access to the active request's `Context` (for request IDs, tenant bindings, or user claims) without threading `c: Context` through every function signature. Because Web Standards do not yet ship an ambient async-context API, `hono/context-storage` wraps Node's `AsyncLocalStorage` in a strictly isolated boundary.

### Architectural Isolation Rule

`src/middleware/context-storage/index.ts` is the **sole module inside `src/` permitted to import `node:async_hooks`**.

- It maintains a single module-private `AsyncLocalStorage<Context>` instance.
- Each request enters its isolated async scope exclusively via `await asyncLocalStorage.run(c, next)`, preventing concurrent interleaved requests on the same isolate from ever cross-contaminating `Context`.
- **No other module in `src/`** may import `node:async_hooks` or `src/middleware/context-storage`. Keeping it strictly opt-in ensures applications that do not import `hono/context-storage` remain 100% free of `node:*` dependencies.

### `getContext()` vs. `tryGetContext()`

`hono/context-storage` intentionally exposes two separate readers so call sites can choose strict vs. optional semantics without `try/catch` boilerplate:

| Helper | Behavior Outside `contextStorage()` Scope | Typical Consumer |
|---|---|---|
| `getContext<Env>()` | Throws `new Error('Context is not available')` | Request-scoped services and route helpers that require a non-nullable `Context<Env>` |
| `tryGetContext<Env>()` | Returns `undefined` | Shared loggers, telemetry hooks, or background jobs that may run both inside and outside HTTP requests |

```ts
import { Hono } from 'hono'
import { contextStorage, getContext, tryGetContext } from 'hono/context-storage'

type AppEnv = {
  Variables: { requestId: string }
}

const app = new Hono<AppEnv>()

// MUST be registered BEFORE any middleware or handler that calls getContext()
app.use('*', contextStorage())

app.use('*', async (c, next) => {
  c.set('requestId', crypto.randomUUID())
  await next()
})

// Deep helper with no `c` parameter
function logAudit(action: string) {
  const ctx = tryGetContext<AppEnv>()
  const requestId = ctx?.get('requestId') ?? 'background'
  console.log(`[${requestId}] ${action}`)
}

function requireRequestId(): string {
  return getContext<AppEnv>().get('requestId')
}

app.get('/orders', (c) => {
  logAudit('list_orders')
  return c.json({ requestId: requireRequestId() })
})
```

### Runtime Requirements and Caveats

- **Cloudflare Workers:** Requires enabling the `nodejs_compat` compatibility flag in `wrangler.toml` / `wrangler.jsonc` so `node:async_hooks` is exposed.
- **Registration order:** Register `app.use('*', contextStorage())` at the very top of your middleware chain (ahead of `requestId`, `logger`, auth, and routes). Any middleware registered *before* `contextStorage()` executes outside the `AsyncLocalStorage.run` scope and will see `tryGetContext() === undefined` / throw in `getContext()`.
- **Detached callbacks:** Standard `async/await`, `Promise.all`, and `setTimeout` preserve `AsyncLocalStorage` context automatically, but third-party connection pools or custom event queues created at startup can occasionally lose async context across pooled worker callbacks—test `getContext()` across custom pools and pass explicit IDs when detaching long-lived background tasks.

---

## Troubleshooting

- **`cache()` silently never caches anything:** Check whether (1) `globalThis.caches` exists on your runtime, (2) requests carry an `Authorization` header, (3) responses emit `Set-Cookie` or `Cache-Control: private|no-store|no-cache`, or (4) the response's `Vary` header includes a header missing from `cache({ vary: [...] })`.
- **`cache()` throws on Deno (`executionCtx` unavailable):** Pass `wait: true` so `cache()` awaits `cache.put()` instead of calling `c.executionCtx.waitUntil()`.
- **`etag()` ETag value doesn't match `shasum` on large files:** Expected for bodies larger than 256 KiB because `generateDigest()` chains 256 KiB chunks incrementally to cap memory usage. Supply a custom `generateDigest` or precomputed `ETag` header if byte-identical SHA-1 digests are required.
- **Compressed responses missing `ETag` or breaking `If-None-Match`:** Place `compress()` *outside* `etag()`, ensure `etag` uses weak comparison (the default), and verify no downstream middleware overwrites `Vary` with `.set('Vary', ...)`.
- **`Error: Context is not available` from `getContext()`:** Verify `app.use('*', contextStorage())` is registered before the calling middleware/route, or switch to `tryGetContext()` for code shared with CLI/cron tasks.

---

## Deep Dive: `cache()` Synthetic Key Anatomy and `QUERY` Body Digests

Because Web Cache API stores (`caches.open(name)`) index entries strictly by `Request` URL and HTTP method—often ignoring `Vary` headers completely and refusing non-`GET` methods—`cache()` (`src/middleware/cache/index.ts`) synthesizes a canonical internal cache URL under `/.hono/cache`:

```text
  Incoming Request:
    QUERY /api/search?page=2
    Accept-Encoding: gzip
    Accept-Language: en-US
    Content-Type: application/json
    Body: {"q":"hono","tags":["edge"]}
          │
          ├─► 1. Check `shouldSkipCache`:
          │       • Method is GET or QUERY? (yes)
          │       • Authorization header absent? (yes)
          │       • crypto.subtle available for QUERY? (yes)
          │       • Read cloned QUERY body up to `maxQueryBodySize` (default 64 KiB)
          │         - If > 64 KiB: `void reader.cancel().catch(() => {})` (non-blocking
          │           to prevent tee'd ReadableStream deadlock!) and bypass cache
          │
          ├─► 2. `createQueryDigest()`:
          │       SHA-256 over representation metadata (`Content-Type`, `Content-Encoding`,
          │       `Content-Language`) + normalized QUERY body bytes
          │
          └─► 3. `createCacheKey()`:
                  Synthetic URL under `/.hono/cache` encoding:
                    • base key (request URL or custom `keyGenerator`)
                    • HTTP method (`GET` vs `QUERY`)
                    • sorted configured `options.vary` header name/value pairs
                    • QUERY SHA-256 digest (when method === 'QUERY')
```

### Why Unconfigured `Vary` Headers Prevent Storage

Suppose a route handler varies its response by `Accept-Language` (`c.header('Vary', 'Accept-Language', { append: true })`), but the application configured `cache({ cacheName: 'pages', vary: ['Accept-Encoding'] })`. If `cache()` stored that response anyway, a French user's response would be served to an English user because `Accept-Language` was not encoded into the synthetic cache key.

To eliminate cross-variant cache poisoning structurally, `cache()` inspects the outgoing response's `Vary` header after `await next()` and **skips storing the response** whenever any `Vary` token is missing from `options.vary`. Always mirror every header a cached route varies on inside `options.vary`.

---

## Deep Dive: `etag()` + `compress()` Wire-Level Trace and Custom Digests

Tracing four consecutive requests against a route wrapped in `app.use('/feed/*', compress(), etag())` illustrates how all RFC 9110 guards work together:

```text
  1) GET /feed/latest  (Accept-Encoding: gzip)
     └─► handler returns 200 JSON (4.2 KiB)
     └─► etag(): streams clone in 256 KiB slices -> sets ETag: "a1b2c3"
     └─► compress(): adds Vary: Accept-Encoding, pipes body through CompressionStream('gzip'),
                     deletes Content-Length, sets Content-Encoding: gzip, weakens ETag -> W/"a1b2c3"

  2) GET /feed/latest  (Accept-Encoding: gzip, If-None-Match: W/"a1b2c3")
     └─► handler returns 200 JSON (4.2 KiB)
     └─► etag(): hashes clone -> "a1b2c3"; stripWeak('W/"a1b2c3"') === '"a1b2c3"' -> MATCH!
                 cancels discarded body (`await c.res.body?.cancel()`), returns 304 Not Modified
                 retaining ONLY RETAINED_304_HEADERS (cache-control, content-location, date, etag, expires, vary)
     └─► compress(): sees status 304 (non-200 / empty body) -> skips completely!

  3) GET /feed/latest  (no Accept-Encoding header)
     └─► handler returns 200 JSON (4.2 KiB)
     └─► etag(): sets ETag: "a1b2c3"
     └─► compress(): adds `Vary: Accept-Encoding` FIRST, then selectEncoding() finds no
                     acceptable encoding -> returns uncompressed identity response STILL carrying Vary!

  4) GET /feed/latest  (Range: bytes=0-99 -> handler returns 206 Partial Content)
     └─► etag(): skips or preserves handler tag
     └─► compress(): sees status 206 -> skips compression so Content-Range byte offsets stay valid!
```

### Supplying a Custom `generateDigest` or Precomputed Handler `ETag`

When responses represent immutable database versions or content-addressed blobs, avoid hashing the response body at all by emitting `ETag` directly in the handler—`etag()` automatically reuses it for `If-None-Match` and `304` handling without cloning or reading the body stream:

```ts
app.get('/docs/:id', async (c) => {
  const doc = await loadDocument(c.req.param('id'))
  // etag() detects this existing header and skips body hashing completely,
  // while still handling weak If-None-Match comparison and 304 Not Modified!
  c.header('ETag', `"doc-${doc.id}-v${doc.revision}"`)
  c.header('Cache-Control', 'public, max-age=60')
  return c.json(doc)
})
```

Alternatively, pass a custom `generateDigest` callback to `etag()` when an external system requires a specific digest format (such as SHA-256):

```ts
import { etag } from 'hono/etag'

app.use(
  '/artifacts/*',
  etag({
    generateDigest: (body) => crypto.subtle.digest('SHA-256', body),
  })
)
```

---

## Testing Caching, Compression, and `contextStorage()`

Verify post-response middleware interactions and `AsyncLocalStorage` scoping deterministically in-process with `app.request()`:

```ts
import { Hono } from '../hono'
import { compress } from '../middleware/compress'
import { etag } from '../middleware/etag'
import { contextStorage, getContext, tryGetContext } from '../middleware/context-storage'

describe('caching, compression, and contextStorage invariants', () => {
  it('weakens strong ETag on gzip compression and matches weakly on If-None-Match', async () => {
    const app = new Hono()
    app.use('*', compress({ threshold: 10 }))
    app.use('*', etag())
    app.get('/data', (c) => {
      c.header('Cache-Control', 'public, max-age=120')
      return c.text('x'.repeat(2048))
    })

    const first = await app.request('/data', {
      headers: { 'Accept-Encoding': 'gzip' },
    })
    expect(first.status).toBe(200)
    expect(first.headers.get('Content-Encoding')).toBe('gzip')
    expect(first.headers.get('Content-Length')).toBeNull()
    expect(first.headers.get('Vary')).toContain('Accept-Encoding')
    const weakTag = first.headers.get('ETag')!
    expect(weakTag.startsWith('W/"')).toBe(true)

    const conditional = await app.request('/data', {
      headers: {
        'Accept-Encoding': 'gzip',
        'If-None-Match': weakTag,
      },
    })
    expect(conditional.status).toBe(304)
    expect(conditional.headers.get('Cache-Control')).toBe('public, max-age=120')
  })

  it('always emits Vary: Accept-Encoding even when falling back to identity', async () => {
    const app = new Hono()
    app.use('*', compress({ threshold: 10 }))
    app.get('/plain', (c) => c.text('y'.repeat(2048)))

    const res = await app.request('/plain') // No Accept-Encoding header
    expect(res.headers.get('Content-Encoding')).toBeNull()
    expect(res.headers.get('Vary')).toContain('Accept-Encoding')
  })

  it('distinguishes tryGetContext() and getContext() outside vs inside request scope', async () => {
    expect(tryGetContext()).toBeUndefined()
    expect(() => getContext()).toThrow('Context is not available')

    const app = new Hono<{ Variables: { trace: string } }>()
    app.use('*', contextStorage())
    app.use('*', async (c, next) => {
      c.set('trace', c.req.header('x-trace') ?? 'none')
      await next()
    })
    app.get('/check', () => {
      const trace = getContext<{ Variables: { trace: string } }>().get('trace')
      return new Response(trace)
    })

    // Interleaved concurrent requests never leak across AsyncLocalStorage scopes
    const [r1, r2] = await Promise.all([
      app.request('/check', { headers: { 'x-trace': 'req-1' } }),
      app.request('/check', { headers: { 'x-trace': 'req-2' } }),
    ])
    expect(await r1.text()).toBe('req-1')
    expect(await r2.text()).toBe('req-2')
  })
})
```

---

## See Also

- [Middleware Subsystem](middleware.md) — Onion execution, post-response stream cancellation, and `Vary` appending rules
- [Writing Middlewares Guide](../guides/writing-middleware.md) — Authoring guidelines for post-response transforms and module augmentations
- [Architecture Overview](../ARCHITECTURE.md) — Web Standards boundary and isolate concurrency rules
