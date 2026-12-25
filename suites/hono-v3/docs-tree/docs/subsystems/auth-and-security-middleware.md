# Auth and Security Middleware (`src/middleware/`)

Hono ships a cohesive suite of security and access-control middlewares—each published as an independent, tree-shakable subpath (`hono/cors`, `hono/csrf`, `hono/body-limit`, `hono/secure-headers`, `hono/serve-static`, `hono/basic-auth`, `hono/bearer-auth`, `hono/jwt`, `hono/jwk`, and `hono/ip-restriction`). Because these middlewares sit directly on the untrusted HTTP perimeter, every one of them enforces strict protocol-level invariants—short-circuiting browser preflights safely, failing closed on missing origin headers, defending against `Transfer-Encoding` request-smuggling bypasses, generating CSP nonces before HTML templates run, and neutralizing directory traversal centrally before storage adapters ever touch disk or KV.

---

## Security Middleware Pipeline Overview

In a production application, security middlewares form concentric defensive rings around route handlers:

```text
  Untrusted HTTP Request
        │
        ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ Ring 1: cors()            Preflight OPTIONS short-circuit (204);    │
  │                           appends Vary: Origin + ACAO post-next()   │
  ├─────────────────────────────────────────────────────────────────────┤
  │ Ring 2: secureHeaders()   Evaluates dynamic CSP callbacks (NONCE)   │
  │                           pre-next(); writes headers post-next()    │
  ├─────────────────────────────────────────────────────────────────────┤
  │ Ring 3: ipRestriction()   Checks client IP via injected GetConnInfo │
  │         csrf()            Blocks cross-site simple-content writes   │
  ├─────────────────────────────────────────────────────────────────────┤
  │ Ring 4: bodyLimit()       Caps payload bytes before body parsing    │
  │                           (guards Transfer-Encoding & chunking)     │
  ├─────────────────────────────────────────────────────────────────────┤
  │ Ring 5: basicAuth() / bearerAuth() / jwt() / jwk()                  │
  │                           Verifies credentials (timingSafeEqual /   │
  │                           Web Crypto), populates c.var, throws 401  │
  ├─────────────────────────────────────────────────────────────────────┤
  │ Ring 6: Route Handler or serveStatic() (path validation + adapter)  │
  └─────────────────────────────────────────────────────────────────────┘
```

Ordering matters: placing `cors()` and `secureHeaders()` outside `csrf()`, `bodyLimit()`, and auth middlewares guarantees that `OPTIONS` preflights succeed without authentication and that `401`/`403`/`413` error responses still carry valid CORS and security headers.

---

## CORS Middleware (`src/middleware/cors/`)

Browser cross-origin requests follow two distinct paths—preflight `OPTIONS` probes and actual requests. `cors()` in `src/middleware/cors/index.ts` handles both while avoiding common RFC and caching pitfalls.

### Pre-Compiled Origin and Method Matchers

At middleware setup time, `cors()` compiles `findAllowOrigin` and `findAllowMethods` matchers once rather than re-branching on option types per request:

- **`origin: '*'` (default):** Emits `Access-Control-Allow-Origin: *` without appending `Vary: Origin` (wildcard responses do not vary by request origin).
- **Exact string (`'https://app.example.com'`):** Emits the origin only on exact match; omits `Access-Control-Allow-Origin` completely on mismatch.
- **String allowlist (`['https://a.example', 'https://b.example']`):** Emits the matched origin from the allowlist; omits the header completely when no origin matches.
- **Callback (`(origin, c) => string | null | undefined | Promise<...>`):** Evaluates dynamically per request; returning `null` or `undefined` omits `Access-Control-Allow-Origin`.

**Why disallowing an origin omits the header instead of throwing `403`:** Omitting `Access-Control-Allow-Origin` lets the browser enforce the Same-Origin Policy cleanly without leaking which origins are on the server's allowlist.

**Credentials rule:** Browsers reject `Access-Control-Allow-Origin: *` combined with `Access-Control-Allow-Credentials: true`. Never work around this by blindly echoing arbitrary `Origin` headers; always pass an explicit allowlist or validated callback when `credentials: true` is set.

### `OPTIONS` Preflight Short-Circuit (`204 No Content`)

When an `OPTIONS` request arrives, `cors()` short-circuits **before** `await next()` so downstream auth checks, rate limiters, or mutation handlers never run on browser preflight probes:

```text
  OPTIONS /api/orders
  Origin: https://app.example.com
  Access-Control-Request-Method: POST
  Access-Control-Request-Headers: Authorization, X-Trace-Id
        │
        ├─► 1. Match Origin -> set Access-Control-Allow-Origin
        ├─► 2. Because origin !== '*', append `Vary: Origin`
        ├─► 3. Emit Access-Control-Allow-Methods, Max-Age, Credentials
        ├─► 4. If `allowHeaders` not configured:
        │       reflect trimmed `Access-Control-Request-Headers`
        │       and append `Vary: Access-Control-Request-Headers`
        ├─► 5. Delete `Content-Length` and `Content-Type` from headers
        │       (keeps 204 RFC-compliant even if outer middleware set defaults)
        └─► 6. Return `new Response(null, {
                 status: 204,
                 statusText: 'No Content',
                 headers: c.res.headers,
               })`
```

On non-`OPTIONS` requests, `cors()` runs `await next()` first, then applies `Access-Control-Allow-Origin`, `Access-Control-Expose-Headers`, `Access-Control-Allow-Credentials`, and—whenever `origin !== '*'`—appends `Vary: Origin` (never overwriting existing `Vary` tokens like `Accept-Encoding`).

```ts
import { cors } from 'hono/cors'

// Register ahead of auth and route handlers
app.use(
  '/api/*',
  cors({
    origin: ['https://app.example.com', 'https://staging.example.com'],
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true,
    maxAge: 600,
  })
)
```

---

## CSRF Middleware (`src/middleware/csrf/`)

Cross-site HTML `<form>` submissions and `navigator.sendBeacon()` can issue state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) without triggering a CORS preflight when using "simple" content types. `csrf()` in `src/middleware/csrf/index.ts` protects cookie-authenticated web apps using standard browser metadata headers—no server-side CSRF token store required.

### Scope of Guarded Requests

`csrf()` evaluates two fast pre-checks before enforcing origin verification:

1. **Safe HTTP methods (`isSafeMethodRe`):** `GET`, `HEAD`, and `OPTIONS` are skipped immediately because they are read-only/preflight methods.
2. **CSRF-capable content types (`isCsrfContentTypeRe`):** Only requests carrying `application/x-www-form-urlencoded`, `multipart/form-data`, `text/plain`, or `text/ping` (case-insensitive media type) are guarded.
   - **Missing `Content-Type` defaults to `'text/plain'`:** If an unsafe request omits `Content-Type` entirely (for example, a bodiless `POST` or untyped fetch/form probe), `csrf()` treats it as `'text/plain'` so it cannot bypass protection.
   - **`application/json` is intentionally skipped:** Browsers already require a CORS preflight before sending cross-origin `application/json` requests, so blocking JSON would add friction without expanding browser security coverage.

### Dual-Header Verification (`Sec-Fetch-Site` OR `Origin`)

For every guarded request, `csrf()` allows the request if **either** `Sec-Fetch-Site` **or** `Origin` passes its configured validator—and fails closed when both headers are missing or rejected:

| Header | Allowed Input Domain | Default Policy | Custom Predicate Support |
|---|---|---|---|
| `Sec-Fetch-Site` | Closed 4-value set validated by `isSecFetchSite()`: `'same-origin' \| 'same-site' \| 'none' \| 'cross-site'` | `'same-origin'` | String, array, or `(secFetchSite, c) => boolean` via `isAllowedSecFetchSite` |
| `Origin` | Request `Origin` header | Exact equality with `new URL(c.req.url).origin` | String, array, or `(origin, c) => boolean` via `isAllowedOrigin` |

Key security behaviors:

- **Strict `Sec-Fetch-Site` narrowing:** `isSecFetchSite()` rejects arbitrary user-supplied header strings before they ever reach a custom predicate callback.
- **Accepting either header avoids false positives:** Modern browsers reliably send `Sec-Fetch-Site`, while older browsers or legitimate same-origin proxies may send only `Origin`. Cross-site browser submissions carry untrusted values for *both* headers, so allowing `secFetchSiteOk || originOk` blocks cross-site attacks without breaking legitimate clients.
- **Fail-closed rejection:** If both headers are absent or neither passes, `csrf()` throws `new HTTPException(403, { res })` so `app.onError` logs and handles the denial.

```ts
import { csrf } from 'hono/csrf'

app.use(
  '/account/*',
  csrf({
    origin: ['https://app.example.com', 'https://admin.example.com'],
    secFetchSite: ['same-origin', 'same-site'],
  })
)
```

> **API client note:** Non-browser scripts or `curl` clients sending `POST` requests with `text/plain`, form-encoded payloads, or no `Content-Type` to CSRF-protected routes must either include an allowed `Origin` / `Sec-Fetch-Site` header or send `Content-Type: application/json`.

---

## Body-Limit Middleware (`src/middleware/body-limit/`)

Unbounded request bodies can exhaust memory on edge isolates and serverless containers. Naive size guards that only read `Content-Length` are trivially bypassed with `Transfer-Encoding: chunked` (RFC 7230 gives `Transfer-Encoding` precedence over `Content-Length`) or by omitting `Content-Length`. Meanwhile, buffering chunks into an array of small `Uint8Array` slices lets an attacker send millions of 1-byte chunks to exhaust allocator overhead while staying below `maxSize`.

### Two-Path Enforcement Model

`bodyLimit({ maxSize, onError? })` in `src/middleware/body-limit/index.ts` handles every request shape deterministically **before** `await next()`:

```text
  Incoming Request
        │
        ├─► !c.req.raw.body  ──────────────────────► Pass straight to `await next()`
        │
        ├─► `content-length` present AND
        │   `transfer-encoding` ABSENT?
        │     ├── size > maxSize ──────────────────► Invoke `onError(c)` (default HTTPException 413)
        │     └── size <= maxSize ─────────────────► Fast path: pass straight to `await next()`
        │
        └─► Chunked (`transfer-encoding` set) OR missing `content-length`:
              1. Drain `c.req.raw.body` up front BEFORE `await next()`
              2. Copy into a single contiguous doubling `Uint8Array` capped at `maxSize`
              3. If cumulative bytes exceed `maxSize`:
                   -> abort reading and invoke `onError(c)` (default HTTPException 413)
              4. If within cap:
                   -> replace `c.req.raw = new Request(c.req.raw, { body: buffer.subarray(0, size) })`
                   -> proceed to `await next()`
```

Why `bodyLimit()` drains up front rather than wrapping `c.req.raw.body` in a lazy `TransformStream`:

- **Guaranteed enforcement:** A lazy counting `TransformStream` never enforces the byte cap if a downstream middleware or handler ignores or short-circuits reading the request stream. Draining up front guarantees `maxSize` is enforced before route business logic executes.
- **Smuggling immunity:** Ignoring `Content-Length` whenever `Transfer-Encoding` is present prevents an attacker from sneaking a huge chunked payload past a small decoy `Content-Length: 10` header.
- **Bounded memory under adversarial chunking:** A single doubling `Uint8Array` capped at `maxSize` keeps heap usage proportional to `maxSize` even if an attacker trickles 1-byte chunks.
- **Downstream compatibility:** Reconstructing `c.req.raw` with `buffer.subarray(0, size)` ensures downstream `c.req.json()`, `c.req.text()`, `c.req.parseBody()`, and `validator()` read the exact verified bytes seamlessly.

**Operational trade-off:** Because chunked or length-less requests passing `bodyLimit` are buffered in memory up to `maxSize` before reaching the route handler, do **not** apply `bodyLimit` globally on routes that stream multi-gigabyte uploads straight to object storage (S3/R2). Scope `bodyLimit` to JSON/form API routes or mount streaming upload endpoints outside its path pattern.

```ts
import { bodyLimit } from 'hono/body-limit'

app.post(
  '/api/upload-avatar',
  bodyLimit({
    maxSize: 5 * 1024 * 1024, // 5 MiB
    onError: (c) => c.json({ error: 'Payload exceeds 5 MiB limit' }, 413),
  }),
  async (c) => {
    const body = await c.req.parseBody()
    return c.json({ received: Boolean(body.file) })
  }
)
```

---

## Secure Headers Middleware (`src/middleware/secure-headers/`)

`secureHeaders()` in `src/middleware/secure-headers/secure-headers.ts` applies defense-in-depth browser security headers (`Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cross-Origin-Opener-Policy`, `Permissions-Policy`, `Content-Security-Policy`, etc.) with minimal per-request overhead.

### Pre-Computed Static Defaults

At middleware factory creation time—**not** on every request—`secureHeaders()` merges caller options against `DEFAULT_OPTIONS`, serializes kebab-cased `Permissions-Policy` and static CSP directives (`getCSPDirectives`), and pre-computes an array of static `[headerName, headerValue]` tuples:

- Every default header can be overridden with a custom string or explicitly disabled by passing `false`.
- **`crossOriginEmbedderPolicy` defaults to `false`:** Enabling `Cross-Origin-Embedder-Policy: require-corp` unconditionally would break third-party images, fonts, and embedded scripts across most apps, so it stays opt-in.
- **`removePoweredBy`:** When enabled (the default), deletes `X-Powered-By` from the final response headers.

### Two-Phase Request Lifecycle (Pre-`next()` Callbacks, Post-`next()` Writes)

Static headers only need to be attached on the way out, but dynamic Content-Security-Policy values—especially per-request cryptographic nonces—must exist *before* JSX or HTML templates render `<script nonce={...}>` tags. `secureHeaders()` splits work cleanly across `await next()`:

```text
  Request arrives at secureHeaders()
        │
        ├─► PRE-next(): Evaluate dynamic CSP directive callbacks `(ctx, directive) => string`
        │     • Built-in `NONCE` callback generates 16 random bytes via `crypto.getRandomValues`
        │     • Encodes as base64 and caches once per request in `ctx.set('secureHeadersNonce', nonce)`
        │     • Reuses the exact same nonce across multiple directives (e.g. `scriptSrc` & `styleSrc`)
        │
        ├─► await next()   (route handler / JSX reads `c.get('secureHeadersNonce')`)
        │
        └─► POST-next(): `setHeaders()` writes pre-computed static tuples + dynamic CSP headers
              • When `overwrite: false`, skips any header already set by the route handler
              • Deletes `X-Powered-By` when `removePoweredBy` is true
```

```tsx
import { secureHeaders, NONCE } from 'hono/secure-headers'

app.use(
  '*',
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", NONCE],
      styleSrc: ["'self'", NONCE],
    },
    crossOriginEmbedderPolicy: false,
  })
)

app.get('/', (c) => {
  const nonce = c.get('secureHeadersNonce')
  return c.html(
    <html>
      <head>
        <style nonce={nonce}>{`body { font-family: sans-serif; }`}</style>
      </head>
      <body>
        <script nonce={nonce}>{`console.log('CSP verified')`}</script>
      </body>
    </html>
  )
})
```

> **Callback constraint:** Custom dynamic CSP callback functions receive `(ctx, directive)` *before* `await next()`. They can read request headers, route params, or outer middleware variables, but must not depend on response headers or status codes produced by downstream route handlers.

---

## Static Asset Security (`src/middleware/serve-static/`)

Serving static files across local filesystems (Bun, Deno, Node) and edge KV stores (Cloudflare Workers) is historically a high-risk surface for path traversal (`../../etc/passwd`), double-encoding bypasses (`%2e%2e`), and double-compressed asset corruption.

Hono solves this by centralizing **all** HTTP and path-validation logic inside runtime-agnostic core `serveStatic()` (`src/middleware/serve-static/index.ts` and `src/middleware/serve-static/path.ts`) while delegating storage I/O to runtime adapters via three injected callbacks: `getContent`, `isDir`, and `join`.

### Path Validation and Traversal Defense Pipeline

1. **Early exits:** Immediately delegates to `await next()` if `c.finalized` is already `true` or `c.req.method` is neither `'GET'` nor `'HEAD'`.
2. **URI decoding (`tryDecodeURI`) and percent-encoding guard:** Decodes `c.req.path` safely. Any remaining or decoded `%` character is **rejected** unless `allowPercentInPath: true` is explicitly enabled *and* the decoded output matches strict `%25`-only decoding—eliminating double-encoding traversal tricks.
3. **Traversal and separator rejection:** Rejects paths containing `.` or `..` segments, double slashes (`//`), or backslashes (`\`) **before** applying `rewriteRequestPath` and joining `root`.
4. **POSIX-only `defaultJoin`:** `defaultJoin` in `src/middleware/serve-static/path.ts` handles POSIX path joining only. OS-specific normalization (such as Windows drive letters and backslashes) stays confined to runtime adapters that pass a custom `join` implementation.
5. **Directory index resolution:** When the adapter's `isDir(path)` returns `true`, `serveStatic` appends `index.html`.
6. **Precompressed sidecar negotiation (`precompressed: true`):** When enabled and the resolved MIME type is missing or matches `COMPRESSIBLE_CONTENT_TYPE_REGEX`, `serveStatic` probes precompressed sidecar files in **`.br` → `.zst` → `.gz`** preference order against `Accept-Encoding` (`q > 0`), sets `Content-Encoding`, and appends `Vary: Accept-Encoding`. Non-compressible MIME types (such as `image/png`, `video/mp4`, or `.zip`) skip sidecar probing to avoid wasted storage lookups or double-compressed artifacts.

```ts
// Always import serveStatic from your runtime adapter — core `hono/serve-static`
// requires an adapter-provided `getContent` callback.
import { serveStatic } from '@hono/bun' // or @hono/deno, @hono/cloudflare-workers

app.use(
  '/assets/*',
  serveStatic({
    root: './public',
    precompressed: true,
    rewriteRequestPath: (path) => path.replace(/^\/assets/, ''),
  })
)
```

---

## Authentication and Network Access Middleware Catalog

Alongside the protocol-level middlewares above, Hono provides five authentication and IP access-control middlewares that share the same security primitives (`timingSafeEqual`, Web Crypto, `HTTPException`, and `GetConnInfo` dependency injection):

| Middleware | Subpath | Mechanism & Key Security Invariants | Context Augmentation / Output |
|---|---|---|---|
| **Basic Auth** | `hono/basic-auth` | Parses `Authorization: Basic ...`; validates required credentials synchronously at factory setup; compares username and password concurrently via `Promise.all([timingSafeEqual(...), timingSafeEqual(...)])`; rejects with `HTTPException(401, { res })` carrying escaped `WWW-Authenticate: Basic realm="..."` | Optional `verifyUser` callback can call `c.set(...)` |
| **Bearer Auth** | `hono/bearer-auth` | Parses `Authorization: Bearer ...` (or custom prefix/header); validates static token(s) via `await timingSafeEqual` or custom `verifyToken` callback; rejects with `HTTPException(401, { res })` and RFC 6750 `WWW-Authenticate` | Optional `verifyToken` callback |
| **JWT** | `hono/jwt` | Verifies JWT via Web Crypto (`src/utils/jwt/`) using an explicit caller-supplied `alg`; rejects `alg: none`, `crit` headers, and non-canonical base64url; throws `HTTPException(401)` on failure | Augments `ContextVariableMap` with `jwtPayload` (`declare module '../..'`), read via `c.get('jwtPayload')` |
| **JWK / JWKS** | `hono/jwk` | Verifies JWTs against remote `jwks_uri` or static JWK keys via `crypto.subtle.importKey` with explicit allowed algorithms; supports `kid` matching and key refresh | Augments `ContextVariableMap` with `jwtPayload` |
| **IP Restriction** | `hono/ip-restriction` | Evaluates IPv4/IPv6 static addresses and CIDR allow/deny rules against the remote address returned by an injected `GetConnInfo` callback (never guesses spoofable `X-Forwarded-For` inside core); rejects with `HTTPException(403)` or custom `onError` | Uses adapter-provided `getConnInfo` from `@hono/cloudflare-workers`, `@hono/vercel`, `@hono/bun`, `@hono/deno`, etc. |

### Combining Auth and IP Restriction With `hono/combine`

Because every security middleware is an isolated, composable `MiddlewareHandler`, you can express complex access policies cleanly using `some`, `every`, and `except` from `hono/combine`:

```ts
import { except, some } from 'hono/combine'
import { bearerAuth } from 'hono/bearer-auth'
import { jwt } from 'hono/jwt'
import { ipRestriction } from 'hono/ip-restriction'
import { getConnInfo } from '@hono/cloudflare-workers'

// Restrict internal admin routes by CIDR
app.use(
  '/internal/*',
  ipRestriction(getConnInfo, {
    allowList: ['10.0.0.0/8', '203.0.113.42'],
  })
)

// Accept either a service API token or a signed user JWT everywhere except /api/health
app.use(
  '/api/*',
  except(
    '/api/health',
    some(
      bearerAuth({ token: 'svc-static-token' }),
      jwt({ secret: 'jwt-signing-secret', alg: 'HS256' })
    )
  )
)
```

---

## Operational Troubleshooting

- **Browser reports CORS failure on `401 Unauthorized`:** Move `cors()` ahead of `jwt()`, `bearerAuth()`, `basicAuth()`, and `csrf()` so `cors()` wraps the `HTTPException` response emitted by `app.onError`.
- **Browser rejects credentialed CORS with `origin: '*'`:** Supply an explicit allowlist array or validated `(origin, c) => ...` callback; `cors()` deliberately refuses to silently echo `Origin` under wildcard configuration.
- **Legitimate webhook or mobile `POST` blocked with `403` by `csrf()`:** Either send `Content-Type: application/json`, scope `csrf()` away from webhook paths (which should authenticate via HMAC webhook signatures instead), or whitelist the expected `Origin`.
- **Chunked upload hits `413` or memory spikes under `bodyLimit()`:** Remember `bodyLimit()` drains chunked requests up to `maxSize` before `next()`. Scope `bodyLimit()` to API routes and bypass it for streaming multi-gigabyte object-storage uploads.
- **`c.get('secureHeadersNonce')` returns `undefined`:** Confirm `secureHeaders()` is registered *before* the route handler and that `NONCE` is actually referenced inside `contentSecurityPolicy` directives.
- **Static files with `%` in filenames return 404:** `serveStatic()` rejects `%` by default to prevent double-encoding traversal; opt in explicitly via `allowPercentInPath: true` only when filenames require literal `%25`-encoded percent signs.

---

## Deep Dive: `serveStatic()` Path Resolution and Sidecar Negotiation Matrix

Because core `serveStatic()` (`src/middleware/serve-static/index.ts`) runs the exact same path-validation pipeline before invoking any adapter's `getContent`, `isDir`, or `join` callbacks, every platform benefits from identical traversal protection and precompressed sidecar selection:

| Incoming Request Path / Header | `serveStatic` Decision | Resulting Behavior |
|---|---|---|
| `GET /static/app.js` | Valid path; joins with `root` | Fetches `./public/app.js`; sets `Content-Type: text/javascript` |
| `HEAD /static/app.js` | Valid `HEAD` method | Fetches metadata/headers identically to `GET`; emits `null` body |
| `POST /static/app.js` | Non-`GET`/`HEAD` method | Immediately calls `await next()` (skipped) |
| `GET /static/../../etc/passwd` | Contains `..` segment | Rejected before `rewriteRequestPath` / `join`; falls through to `next()` |
| `GET /static/%2e%2e/secret.env` | Decodes via `tryDecodeURI` → `..` | Rejected before `rewriteRequestPath` / `join` |
| `GET /static/100%25.txt` (`allowPercentInPath: false`) | Contains `%` after/during decode | Rejected by default percent guard |
| `GET /static/100%25.txt` (`allowPercentInPath: true`) | Matches strict `%25`-only decoding | Allowed; resolves `100%.txt` |
| `GET /static/a//b.js` or `/static/a\b.js` | Contains `//` or `\` | Rejected before `rewriteRequestPath` / `join` |
| `GET /docs/` (`isDir` returns `true`) | Directory match | Appends `index.html` → serves `./public/docs/index.html` |
| `GET /app.js` + `Accept-Encoding: gzip, br` (`precompressed: true`) | Compressible MIME type (`COMPRESSIBLE_CONTENT_TYPE_REGEX`) | Probes `.br` → `.zst` → `.gz`; serves `app.js.br` with `Content-Encoding: br` and `Vary: Accept-Encoding` |
| `GET /logo.png` + `Accept-Encoding: br` (`precompressed: true`) | Non-compressible MIME type (`image/png`) | Skips sidecar probes; serves `logo.png` directly |

---

## Deep Dive: Complete Security Stack Recipe for Browser + API Gateways

Most production Hono services serve both browser-facing HTML pages (cookie sessions, CSRF, CSP nonces) and cross-origin API endpoints (CORS, Bearer/JWT auth, payload caps). Scoping each security middleware to its exact path boundary avoids friction while keeping defense in depth intact:

```tsx
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { csrf } from 'hono/csrf'
import { bodyLimit } from 'hono/body-limit'
import { secureHeaders, NONCE } from 'hono/secure-headers'
import { jwt } from 'hono/jwt'
import { ipRestriction } from 'hono/ip-restriction'
import { getConnInfo } from '@hono/cloudflare-workers'

const ALLOWED_ORIGINS = new Set([
  'https://app.example.com',
  'https://admin.example.com',
])

const app = new Hono()

// 1. Global security headers with per-request CSP nonce evaluated pre-next()
app.use(
  '*',
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", NONCE],
      styleSrc: ["'self'", NONCE],
      frameAncestors: ["'none'"],
    },
    strictTransportSecurity: 'max-age=63072000; includeSubDomains; preload',
    xFrameOptions: 'DENY',
    overwrite: false, // Allows specific routes (e.g. embeddable widgets) to override headers
  })
)

// 2. CORS mounted ahead of auth on /api/* so preflights (204) & 401 errors carry CORS headers
app.use(
  '/api/*',
  cors({
    origin: (origin) => (ALLOWED_ORIGINS.has(origin) ? origin : undefined),
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true,
    maxAge: 600,
  })
)

// 3. Body cap on JSON/form API routes (excluded from streaming /uploads/* route)
app.use(
  '/api/*',
  bodyLimit({
    maxSize: 256 * 1024, // 256 KiB
  })
)

// 4. JWT auth for /api/*
app.use('/api/*', jwt({ secret: 'signing-secret', alg: 'HS256' }))

// 5. CSRF guard on cookie-authenticated HTML form routes
app.use(
  '/web/*',
  csrf({
    origin: ['https://app.example.com'],
    secFetchSite: 'same-origin',
  })
)

// 6. CIDR restriction on internal ops endpoints using authoritative adapter IP
app.use(
  '/ops/*',
  ipRestriction(getConnInfo, {
    allowList: ['10.0.0.0/8', '198.51.100.0/24'],
  })
)

// Route opting out of X-Frame-Options while keeping all other secureHeaders (overwrite: false)
app.get('/embed/widget', (c) => {
  c.header('X-Frame-Options', 'SAMEORIGIN')
  const nonce = c.get('secureHeadersNonce')
  return c.html(<script nonce={nonce}>{`window.__widgetReady = true`}</script>)
})
```

### Key Interactions Verified in This Stack

- **No double-handling of `OPTIONS`:** `cors()` intercepts `OPTIONS /api/*`, deletes stale `Content-Length` / `Content-Type`, reflects trimmed `Access-Control-Request-Headers` with `Vary: Access-Control-Request-Headers`, appends `Vary: Origin`, and returns `204 No Content` before `bodyLimit()` or `jwt()` ever runs.
- **No `413` bypass via chunked transfer:** Even if a client sends `Transfer-Encoding: chunked` alongside a forged `Content-Length: 12`, `bodyLimit()` ignores `Content-Length`, drains up to 256 KiB into a single bounded doubling `Uint8Array`, and triggers `HTTPException(413)` before `jwt()` or route JSON parsing runs.
- **Per-route header customization:** Setting `overwrite: false` on `secureHeaders()` lets `/embed/widget` supply its own `X-Frame-Options` while still inheriting `Strict-Transport-Security`, `X-Content-Type-Options`, and the dynamic CSP `NONCE` header.
- **Consistent `HTTPException` audit trail:** Rejections from `csrf()` (`403`), `bodyLimit()` (`413`), `jwt()` (`401`), `basicAuth()` (`401`), `bearerAuth()` (`401`), and `ipRestriction()` (`403`) all flow into `app.onError(err, c)` for centralized structured logging.

---

## See Also

- [Security Engineering Guide](../security.md) — Threat model, Web Crypto JWT verification, `timingSafeEqual`, prototype pollution, and ReDoS defenses
- [Middleware Subsystem](middleware.md) — Onion execution, global middleware ordering, `HTTPException`, and `Vary` rules
- [Writing Middlewares Guide](../guides/writing-middleware.md) — Contributor handbook for authoring and testing middlewares under `src/middleware/`
- [Runtime Adapters](adapters.md) — How adapters supply `getContent`/`isDir`/`join` for `serveStatic` and `getConnInfo` for `ipRestriction`
