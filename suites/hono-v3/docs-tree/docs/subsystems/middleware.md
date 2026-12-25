# Middleware Subsystem (`src/middleware/`)

Middlewares wrap route handlers in an async onion pipeline to handle cross-cutting HTTP behavior—authentication, CORS, CSRF protection, body limits, compression, ETag validation, caching, logging, security headers, method overrides, static file serving, and request timing. Every built-in middleware lives in its own directory under `src/middleware/<name>/index.ts` and ships as an independent, tree-shakable subpath export (`hono/<name>`).

> **See also:** [Auth & Security Middleware](auth-and-security-middleware.md) for deep dives on `basic-auth`, `bearer-auth`, `jwt`, `jwk`, `cors`, `csrf`, `secure-headers`, `ip-restriction`, `body-limit`, and `timeout`; [Caching & Compression](caching-and-compression.md) for `etag`, `compress`, `cache`, and `serve-static`; [Writing Middlewares](../guides/writing-middleware.md) for end-to-end authoring and testing; [Request Lifecycle Guide](../guides/request-lifecycle.md); [Build & Packaging](../build-and-packaging.md) for module augmentation & `build/declaration-emit.test.ts`; [Security Guide](../security.md); and [Utilities & Internals](../utils-and-internals.md).

---

## The Onion Execution Model (`src/compose.ts`)

When `router.match(method, path)` returns multiple handlers `[mw1, mw2, routeHandler]`, `HonoBase` executes them sequentially through `compose` (`src/compose.ts`). Each middleware receives `(c: Context, next: Next)` and runs logic both before and after `await next()`:

```text
  HTTP Request
       │
       ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ mw1: requestId / timing / logger   (before next: start timer)       │
  │   ┌───────────────────────────────────────────────────────────────┐ │
  │   │ mw2: cors                      (before next: OPTIONS check)   │ │
  │   │   ┌─────────────────────────────────────────────────────────┐ │ │
  │   │   │ mw3: auth / validator      (before next: verify/parse)  │ │ │
  │   │   │   ┌───────────────────────────────────────────────────┐ │ │ │
  │   │   │   │ routeHandler(c)        returns c.json(data, 200)  │ │ │ │
  │   │   │   └─────────────────────────┬─────────────────────────┘ │ │ │
  │   │   │                             ▼                           │ │ │
  │   │   │ mw3: (after next)          e.g. etag / compress         │ │ │
  │   │   └─────────────────────────────┬───────────────────────────┘ │ │
  │   │                                 ▼                             │ │
  │   │ mw2: cors                      (after next: append Vary, ACAO)│ │
  │   └─────────────────────────────────┬─────────────────────────────┘ │
  │                                     ▼                               │
  │ mw1: timing / logger               (after next: Server-Timing, log) │
  └─────────────────────────────────────┬───────────────────────────────┘
                                        ▼
  HTTP Response (c.res)
```

### Inside `compose`: Dispatch, Short-Circuiting, and Error Capture

`compose(middleware, onError, onNotFound)` walks the matched handler array via an indexed recursive `dispatch(i)` function:

1. **Double-`next()` guard:** `compose` tracks the highest index `i` reached. Calling `await next()` more than once in the same middleware throws `new Error('next() called multiple times')`.
2. **Short-circuiting with a `Response`:** If a middleware returns a `Response` (for example, `cors` handling an `OPTIONS` preflight with `204`, or `cache` returning a cache hit), `compose` sets `c.res = res`, marks `c.finalized = true`, and unwinds without calling inner middlewares.
3. **Error interception (`c.error`):** If an inner middleware or route handler throws (including `HTTPException`), `compose` catches the exception, stores it in `c.error`, and invokes `onError(err, c)` to produce an error `Response` on `c.res`. Because the error is converted into `c.res` at that boundary, **outer middlewares running after `await next()` still execute**—allowing `cors` to attach `Access-Control-Allow-Origin` and `logger`/`timing` to record the failed status code cleanly.
4. **Replacing `c.res`:** Post-response middlewares can reassign `c.res = new Response(...)` after `await next()`. Note that headers staged via `c.header(...)` *before* `await next()` are only applied automatically when a handler creates a response through `c.text`/`c.json`/`c.body`/`c.html`/`c.newResponse`; modifying or appending headers *after* `await next()` guarantees they attach even if an inner handler returned a raw `new Response(...)` or replaced `c.res`.

---

## Recommended Production Middleware Ordering

Order matters significantly in an onion pipeline. A typical production API registers global middlewares in this order:

1. **`requestId()`** — Generates or propagates `X-Request-Id` so all subsequent logs and errors share the correlation ID.
2. **`logger()` / `timing()`** — Wraps the entire request lifecycle to capture accurate wall-clock latency and final HTTP status codes (including `401`/`403`/`500` error responses).
3. **`cors()`** — Placed *before* authentication and CSRF middlewares so `OPTIONS` preflights succeed without credentials and `401`/`403` error responses still carry `Access-Control-Allow-Origin` and `Vary: Origin`.
4. **`secureHeaders()`** — Attaches security response headers (`Content-Security-Policy`, `X-Content-Type-Options`, `Strict-Transport-Security`, etc.) on the way out.
5. **`csrf()` / `ipRestriction()`** — Rejects unauthorized origins or blocked CIDRs before parsing request bodies.
6. **`bodyLimit()` / `timeout()`** — Protects downstream parsers from oversized streams (`413`) and runaway handlers (`504`).
7. **`basicAuth()` / `bearerAuth()` / `jwt()` / `jwk()`** — Authenticates the caller and populates `c.var`.
8. **`etag()` / `compress()` / `cache()`** — Post-processes successful responses after `await next()`. *(When combining `etag` and `compress`, register `compress` outside `etag` or test weak ETag interaction carefully so `Content-Encoding` and `ETag` stay consistent for conditional `If-None-Match` requests.)*
9. **`validator()`** — Validates route-specific `json`/`form`/`query`/`param`/`header`/`cookie` inputs right before the route handler.

---

## Built-In Middleware Catalog

| Subpath | Directory | Stage | Notes |
|---|---|---|---|
| `hono/basic-auth` | `src/middleware/basic-auth/` | Pre | HTTP Basic Auth with `timingSafeEqual` & escaped `WWW-Authenticate` |
| `hono/bearer-auth` | `src/middleware/bearer-auth/` | Pre | Bearer token auth with `timingSafeEqual` & `WWW-Authenticate` |
| `hono/jwt` | `src/middleware/jwt/` | Pre | Web Crypto JWT verification; augments `ContextVariableMap` (`jwtPayload`) |
| `hono/jwk` | `src/middleware/jwk/` | Pre | Remote/local JWKS verification |
| `hono/cors` | `src/middleware/cors/` | Pre & Post | Preflight handling, origin matching, `Vary` appending |
| `hono/csrf` | `src/middleware/csrf/` | Pre | `Origin` and `Sec-Fetch-Site` validation |
| `hono/body-limit` | `src/middleware/body-limit/` | Pre | Streaming body byte cap (`413`) |
| `hono/etag` | `src/middleware/etag/` | Post | Weak/strong ETag digesting, `HEAD` & `304 Not Modified` handling |
| `hono/compress` | `src/middleware/compress/` | Post | `gzip`/`deflate` `CompressionStream` encoding & `Vary: Accept-Encoding` |
| `hono/cache` | `src/middleware/cache/` | Pre & Post | Web Cache API middleware |
| `hono/combine` | `src/middleware/combine/` | Combinator | `some`, `every`, `except` conditional middleware composition |
| `hono/context-storage` | `src/middleware/context-storage/` | Wrapper | `AsyncLocalStorage` context access (sole `node:async_hooks` exception in `src/`) |
| `hono/ip-restriction` | `src/middleware/ip-restriction/` | Pre | IPv4/IPv6 CIDR allow/deny rules |
| `hono/language` | `src/middleware/language/` | Pre | `Accept-Language` / cookie / query locale negotiation |
| `hono/logger` | `src/middleware/logger/` | Pre & Post | Structured request/response logging |
| `hono/method-override` | `src/middleware/method-override/` | Pre | Form/header/query method tunneling |
| `hono/pretty-json` | `src/middleware/pretty-json/` | Post | Pretty-prints JSON responses on `?pretty` |
| `hono/request-id` | `src/middleware/request-id/` | Pre & Post | `X-Request-Id` generation; augments `ContextVariableMap` (`requestId`) |
| `hono/secure-headers` | `src/middleware/secure-headers/` | Post | Security headers (`CSP`, `HSTS`, `Referrer-Policy`, etc.) |
| `hono/serve-static` | `src/middleware/serve-static/` | Handler | Core runtime-agnostic static file middleware wrapped by adapters |
| `hono/timeout` | `src/middleware/timeout/` | Wrapper | Request deadline enforcement (`504`) |
| `hono/timing` | `src/middleware/timing/` | Pre & Post | RFC `Server-Timing` metrics (`startTime`, `endTime`, `setMetric`) |
| `hono/trailing-slash` | `src/middleware/trailing-slash/` | Pre | `appendTrailingSlash` / `trimTrailingSlash` |

---

## Authoring Built-In Middlewares: Isolation, Naming, and Options

Every built-in middleware is published as an independent subpath (`hono/<name>`). Whether writing a new built-in middleware or updating an existing one under `src/middleware/<name>/`, follow four architectural conventions:

### 1. Strict Sibling Isolation

A middleware under `src/middleware/<name>/` MUST NOT import from any sibling `src/middleware/<other>/` directory. Even a small utility import between two middlewares entangles their tree-shaking graphs and inflates downstream bundles for users who only imported one subpath. Whenever two middlewares need shared logic, promote that logic downward into `src/utils/` (for stateless primitives) or `src/helper/` first.

### 2. Entry-Point Layout and `@module` JSDoc Header

Every built-in middleware lives at `src/middleware/<name>/index.ts` starting with a leading `/** @module ... */` JSDoc block (as in `src/middleware/etag/index.ts`), paired with an ESM-only entry in `package.json` `exports` and `jsr.json` (see [docs/build-and-packaging.md](../build-and-packaging.md)).

### 3. Named Factory Handler and Non-Mutating Option Defaults

Every middleware factory MUST:
- Validate required options synchronously at factory initialization and throw a plain `Error` immediately if misconfigured (fail fast at startup).
- Compute defaults into a new object (`const opts = { ...defaults, ...options } satisfies ...`) or local `const` bindings—**never** mutate the caller's `options` object in place (an older legacy pattern that breaks `Object.freeze()` configs and corrupts options objects shared across routes).
- Return a **named** `async function <name>(c, next)` typed as `MiddlewareHandler` rather than an anonymous arrow function, so production stack traces and `inspectRoutes(app)` / `showRoutes(app)` diagnostics display clear middleware names.

```ts
/**
 * @module
 * Example Middleware for Hono.
 */
import type { MiddlewareHandler } from '../../types'

export type ExampleOptions = {
  headerName?: string
  maxAge?: number
}

const defaults: Required<ExampleOptions> = {
  headerName: 'X-Example',
  maxAge: 60,
}

export const example = (options?: ExampleOptions): MiddlewareHandler => {
  const opts = {
    ...defaults,
    ...options,
  } satisfies Required<ExampleOptions>

  return async function example(c, next) {
    await next()
    c.res.headers.set(opts.headerName, String(opts.maxAge))
  }
}
```

See `src/middleware/cors/index.ts` and `src/middleware/etag/index.ts` for canonical exemplars, and [Writing Middlewares](../guides/writing-middleware.md) for a step-by-step authoring walkthrough.

---

## Fatal Request Rejections Throw `HTTPException`

Applications attach centralized logging, metrics, and error formatting via `app.onError(err, c)`. If a middleware returns an ad-hoc `c.text('Unauthorized', 401)` directly, `app.onError` never sees the rejection; if it throws a plain `Error`, `app.onError` treats it as an unhandled `500 Internal Server Error`.

All fatal request rejections in `src/middleware/**` (and `src/validator/**`)—`400` malformed payloads, `401`/`403` authentication or origin failures, `413` payload limits, `429`/`503` policy rejections—MUST throw `new HTTPException(status, options)` imported from `src/http-exception.ts`:

```ts
import { HTTPException } from '../../http-exception'

// Status + message:
throw new HTTPException(403, { message: 'Forbidden origin' })

// Custom headers (WWW-Authenticate, Retry-After) or structured body via `{ res }`:
const res = new Response('Unauthorized', {
  status: 401,
  headers: {
    'WWW-Authenticate': `Basic realm="${escapedRealm}"`,
  },
})
throw new HTTPException(401, { res })
```

`HTTPException` carries a typed `ContentfulStatusCode`, surfaces cleanly in `app.onError`, and still renders a sensible default `Response` via `err.getResponse()`.

---

## Authentication Middlewares (`basic-auth`, `bearer-auth`, `jwt`, `jwk`)

Authentication middlewares enforce four strict invariants (see `src/middleware/basic-auth/index.ts`, [Auth & Security Middleware](auth-and-security-middleware.md), and [Security Engineering Guide](../security.md)):

1. **Constant-time credential comparison with `timingSafeEqual`:**
   Any middleware comparing credentials, passwords, API keys, bearer tokens, or HMAC digests MUST use `await timingSafeEqual(a, b)` from `src/utils/buffer.ts`—never `===` or `!==` (which leak secret length and prefix bytes through timing side channels) and never `node:crypto`'s `timingSafeEqual` (which breaks Cloudflare Workers and browsers). `src/utils/buffer.ts` hashes both inputs with Web Crypto SHA-256 and runs a constant-time XOR comparison, so verification in auth middlewares is always `async`.
2. **Concurrent comparison of multiple fields (`Promise.all`):**
   When verifying multiple secret fields (such as username and password in Basic Auth), evaluate all comparisons concurrently via `Promise.all` before combining results so short-circuit `&&` does not leak which field failed.
3. **Synchronous factory option validation:**
   Throw `Error` synchronously inside the factory if required secrets, tokens, or verifier callbacks are missing or non-string.
4. **Escaped `WWW-Authenticate` challenges on `401`:**
   On authentication failure, throw `new HTTPException(401, { res })` carrying an RFC 9110 `WWW-Authenticate` header, escaping `\` and `"` inside quoted `realm` and challenge parameter values to prevent header injection.

---

## Post-Response Transform Middlewares (`etag`, `compress`, `cache`, `pretty-json`)

Middlewares that inspect or replace `c.res` after `await next()` run directly on Web Standard `Response` streams. Failing to guard status codes, `HEAD` requests, or locked streams leads to runtime crashes, resource leaks in Cloudflare Workers / Deno / Node `undici`, and RFC 9110 violations.

Every post-response transform middleware MUST uphold four rules (see `src/middleware/etag/index.ts`, `src/middleware/compress/index.ts`, and [Caching & Compression](caching-and-compression.md)):

### 1. Guard Non-`ok` and Bodiless Statuses

Skip non-`ok` responses (`!c.res.ok`) and bodiless statuses (`204 No Content`, `304 Not Modified`) unless the middleware explicitly handles them. Constructing a `204` or `304` `Response` with a non-null body throws a `TypeError` in the Fetch API and violates HTTP framing.

### 2. Preserve Headers on `HEAD` Without Attaching a Body

Handle `HEAD` requests symmetrically with `GET`: compute and attach the exact same response headers (`ETag`, `Content-Encoding`, `Content-Length`, `Vary`), while leaving the response body `null`. Stripping headers on `HEAD` breaks HTTP caches and conditional validators.

### 3. Clone Before Inspecting; Cancel Discarded Streams

Never call `await c.res.arrayBuffer()` or `await c.res.text()` directly on `c.res` when the transform might decide to keep the original response unchanged—reading the body locks `c.res.body` permanently.

- Read via `const cloned = c.res.clone()` whenever the original `c.res` may still be returned.
- Whenever replacing `c.res` with a newly built `Response`, call `await c.res.body?.cancel()` on the discarded stream first so underlying buffers and sockets are released immediately across Workers, Deno, and Node `undici`.

### 4. Retain RFC 9110 Headers on `304 Not Modified`

When a conditional middleware (like `etag`) turns a `200 OK` response into `304 Not Modified` after matching `If-None-Match`, cancel the old body and preserve the RFC 9110 `RETAINED_304_HEADERS` set:

- `cache-control`
- `content-location`
- `date`
- `etag`
- `expires`
- `vary`

```ts
// Pattern from src/middleware/etag/index.ts
const RETAINED_304_HEADERS = [
  'cache-control',
  'content-location',
  'date',
  'etag',
  'expires',
  'vary',
]
```

---

## `Vary` Headers: Append, Never Overwrite

Multiple middlewares and route handlers condition their output on different request headers (`Origin`, `Accept-Encoding`, `Accept-Language`, `Authorization`, `Access-Control-Request-Headers`, or custom API-versioning headers). Calling `c.header('Vary', 'Origin')` or `c.res.headers.set('Vary', ...)` silently wipes out `Vary` values emitted by downstream routes or sibling middlewares, causing shared CDNs and caches to serve poisoned responses.

Every middleware whose response varies by a request header MUST:

1. **Append, never overwrite:** Use `c.header('Vary', headerName, { append: true })` or `c.res.headers.append('Vary', headerName)`—never `set('Vary', ...)`.
2. **Apply after `await next()`** (or directly on early-return preflight responses), ensuring downstream `c.res` replacements never discard the header.

Follow `src/middleware/cors/index.ts` as the reference implementation (see also [Caching & Compression](caching-and-compression.md) for multi-middleware `Vary` composition).

---

## Case-Insensitive Media-Type Inspection

Any middleware inspecting `Content-Type` (for example, `src/middleware/method-override/index.ts`) MUST strip parameters and normalize to lowercase before comparing:

```ts
const contentType = c.req.header('content-type')?.split(';')[0].trim().toLowerCase()
```

Never compare raw `Content-Type` strings with case-sensitive checks or `startsWith('multipart/form-data')`, which breaks on `Multipart/Form-Data; boundary=...` and over-matches prefix collisions. See [Security Engineering Guide](../security.md#case-insensitive-http-media-types-and-escaped-dynamic-regexp) and [Utilities & Internals](../utils-and-internals.md).

---

## Module Augmentations (`declare module`) in `src/middleware/**`

Middlewares that populate typed variables on `Context` (such as `jwtPayload` in `src/middleware/jwt/index.ts` or `requestId` in `src/middleware/request-id/index.ts`) extend `ContextVariableMap` via TypeScript `declare module` augmentation.

Because Hono must type-check directly from `src/` under Deno (`deno check`) while also publishing `.d.ts` files for downstream Node TypeScript consumers (`moduleResolution: NodeNext`):

- Inside `src/middleware/**`, ALWAYS target the **bare extensionless relative specifier** (`declare module '../..'` or `declare module '../../context'`), **NEVER** `'../../index.js'` or `'../../context.js'`. Writing `.js` in `src/` breaks Deno with `TS2664` because no `.js` files exist in `src/`.
- The `.js` extension is rewritten strictly during `.d.ts` emit by `addExtensionToModuleAugmentationInDts` in `build/dts-plugins.ts`.
- Every middleware adding or changing a `ContextVariableMap` or core module augmentation MUST be covered by a fixture test in `build/declaration-emit.test.ts` (under `build/fixtures/`).

See [docs/build-and-packaging.md](../build-and-packaging.md#middleware-module-augmentation-and-dts-rewriting) and [docs/guides/writing-middleware.md](../guides/writing-middleware.md) for the complete `.d.ts` emit mechanics and `build/declaration-emit.test.ts` fixture workflow.

---

## Combining and Scoping Middlewares

For application-level composition, `hono/combine` provides logical combinators (`some`, `every`, `except`) that wrap existing middlewares without duplicating route declarations:

```ts
import { except, some } from 'hono/combine'
import { bearerAuth } from 'hono/bearer-auth'
import { basicAuth } from 'hono/basic-auth'

// Allow either Bearer OR Basic auth on /api/*, except /api/public/*
app.use(
  '/api/*',
  except(
    '/api/public/*',
    some(bearerAuth({ token }), basicAuth({ username, password }))
  )
)
```

For custom user-land middlewares outside `src/middleware/`, prefer `createMiddleware` from `hono/factory` so `c.var`, `c.env`, and path parameters remain strongly typed without manual generic boilerplate.

---

## Troubleshooting Common Middleware Issues

- **CORS headers missing on `401`/`403`/`500` responses:** Ensure `cors()` is registered *before* auth and validation middlewares so it wraps the error response returned by `app.onError`.
- **`TypeError: Body is unusable` or `Body already used`:** Check whether a post-response middleware consumed `c.res` without `c.res.clone()`, or whether a pre-handler middleware read `c.req.raw` directly instead of using `HonoRequest`'s cached helpers.
- **`Vary` header losing `Accept-Encoding` or `Origin`:** Audit every middleware in the stack to ensure none calls `c.header('Vary', ...)` without `{ append: true }` or `c.res.headers.set('Vary', ...)`.
- **Middleware skipping `/api` when registered as `app.use('/api/*', ...)`:** Remember `/api/*` matches `/api/` and `/api/foo`; verify effective matching patterns with `showRoutes(app)` from `hono/dev`.


---

## Deep Dive: Conditional Requests, `etag`, and `compress`

Understanding how post-response middlewares interact over HTTP caching and compression prevents subtle production bugs:

```text
  Client                                    Hono (compress -> etag -> handler)
    │                                                     │
    ├─ GET /report.json                                   │
    │  Accept-Encoding: gzip                              │
    │ ───────────────────────────────────────────────────►│ handler returns 200 JSON (4 KB)
    │                                                     │ etag clones body, hashes SHA-1/custom,
    │                                                     │   sets ETag: "abc123", preserves body
    │                                                     │ compress pipes body through CompressionStream('gzip'),
    │                                                     │   sets Content-Encoding: gzip,
    │                                                     │   appends Vary: Accept-Encoding
    │ ◄───────────────────────────────────────────────────│
    │  200 OK                                             │
    │  ETag: W/"abc123"                                   │
    │  Content-Encoding: gzip                             │
    │  Vary: Accept-Encoding                              │
    │                                                     │
    ├─ GET /report.json                                   │
    │  If-None-Match: W/"abc123"                          │
    │ ───────────────────────────────────────────────────►│ handler returns 200 JSON
    │                                                     │ etag computes matching ETag:
    │                                                     │   1. awaits c.res.body?.cancel()
    │                                                     │   2. builds 304 Not Modified retaining ONLY
    │                                                     │      RETAINED_304_HEADERS (cache-control,
    │                                                     │      content-location, date, etag, expires, vary)
    │                                                     │ compress sees status 304 (bodiless/non-ok) -> skips!
    │ ◄───────────────────────────────────────────────────│
    │  304 Not Modified (no body)                         │
    │                                                     │
    ├─ HEAD /report.json                                  │
    │ ───────────────────────────────────────────────────►│ handler computes GET response
    │                                                     │ etag sets ETag header, leaves body null
    │                                                     │ compress preserves headers, leaves body null
    │ ◄───────────────────────────────────────────────────│
    │  200 OK (ETag + headers, zero body bytes)           │
```

Key takeaways from this sequence:
- Every discarded body stream is canceled via `await c.res.body?.cancel()` so connection pools and Workers isolates never leak resources.
- `304 Not Modified` and `204 No Content` pass untouched through `compress` because post-response middlewares skip bodiless and non-`ok` statuses.
- `Vary` is always appended (`append: true`) so `compress`, `cors`, and route-level caching directives compose without clobbering one another.

---

## Deep Dive: CORS Preflight vs. Actual Requests (`src/middleware/cors/`)

`cors()` handles two distinct HTTP flows:

1. **Preflight (`OPTIONS` with `Access-Control-Request-Method`):**
   - Evaluates the `origin` option (static string, string array, or `(origin, c) => string | null | undefined`).
   - Short-circuits with `204 No Content`, setting `Access-Control-Allow-Origin`, `Access-Control-Allow-Methods`, `Access-Control-Allow-Headers`, optional `Access-Control-Allow-Credentials` and `Access-Control-Max-Age`, and appending `Vary: Origin` (plus `Vary: Access-Control-Request-Headers` / `Access-Control-Request-Method` when echoed dynamically).
2. **Actual request (`GET`, `POST`, `PUT`, `DELETE`, etc.):**
   - Calls `await next()` first so the route handler (or `app.onError`) produces `c.res`.
   - Applies `Access-Control-Allow-Origin`, `Access-Control-Expose-Headers`, and `Access-Control-Allow-Credentials` onto `c.res.headers`, and appends `Vary: Origin` via `c.res.headers.append('Vary', 'Origin')` whenever the origin varies dynamically (not `*`).

Because `cors()` runs *after* `await next()` for actual requests, registering `cors()` outside `jwt()` / `basicAuth()` / `validator()` ensures browsers still see CORS headers on `400`/`401`/`403` error responses instead of opaque network-level CORS failures.

---

## Deep Dive: Streaming Body Limits (`body-limit`) and Deadlines (`timeout`)

### `bodyLimit` (`src/middleware/body-limit/`)

Naive body-size middlewares trust `Content-Length` alone, which attackers bypass trivially using `Transfer-Encoding: chunked` or omitting `Content-Length`. Hono's `bodyLimit` middleware protects both paths:

1. Checks the declared `Content-Length` header up front—if it already exceeds `maxSize`, throws `HTTPException(413)` (or invokes custom `onError`) immediately without reading a single byte.
2. Wraps `c.req.raw.body` in a byte-counting `TransformStream` when streaming, aborting and rejecting with `413 Content Too Large` the moment actual streamed bytes cross `maxSize`—preventing OOM attacks on memory-constrained edge isolates.

### `timeout` (`src/middleware/timeout/`)

`timeout(duration, exception?)` races `await next()` against a `setTimeout` promise (clearing the timer in `finally` so no dangling timers keep Node/Bun/Deno event loops alive). If the timer fires first, it throws `new HTTPException(504, { message: 'Gateway Timeout' })` (or the caller's custom `HTTPException` factory).

---

## Deep Dive: `context-storage` (`AsyncLocalStorage`)

`src/middleware/context-storage/` is the **only** module inside `src/` permitted to import `node:async_hooks`. It wraps `await next()` inside `AsyncLocalStorage.run(c, next)` so deeply nested domain services, loggers, or repositories can retrieve the current request's `Context` via `getContext<AppEnv>()` without threading `c` through every function parameter.

- Works out of the box on Node.js, Bun, Deno, and Cloudflare Workers (with the `nodejs_compat` compatibility flag enabled).
- Kept strictly isolated inside `src/middleware/context-storage/` so applications that do not import `hono/context-storage` have zero `node:*` references anywhere in their bundle.
