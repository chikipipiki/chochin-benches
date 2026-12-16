# Built-In Middlewares

Covers: `src/middleware/**`, `build/dts-plugins.ts`

Middleware isolation and naming, response-transform HEAD/status guards, Vary header appending, auth timing-safe checks, and Deno/NodeNext module augmentation.

---

### Auth middlewares compare secrets with timingSafeEqual and emit WWW-Authenticate

### Context

Comparing API keys, passwords, bearer tokens, or HMAC signatures with `===` leaks secret length and prefix bytes through timing side channels. Inconsistent 401 responses also break HTTP clients that expect RFC 9110 `WWW-Authenticate` challenges.

### Decision

Any middleware comparing credentials, tokens, API keys, or digests MUST use `await timingSafeEqual(...)` from `src/utils/buffer.ts` (never `===` or `!==`), MUST validate required secret/verifier options synchronously at factory initialization (throwing `Error` if missing or non-string), and MUST throw `HTTPException(401, { res })` containing a properly escaped `WWW-Authenticate` header on authentication failure.

### Why

- `timingSafeEqual` hashes both inputs with Web Crypto SHA-256 and runs a constant-time XOR comparison, working across all Web Standard runtimes.
- Escaping `\` and `"` inside quoted `realm` / challenge parameters prevents header injection.
- Rejected: `node:crypto`'s `timingSafeEqual` — breaks Cloudflare Workers and browsers.

### Consequences

- Credential comparison in middlewares is always `async` (using `await timingSafeEqual`).
- Multiple credential fields (e.g., username and password) should be compared with `Promise.all` so short-circuiting does not leak which field failed.

### Reuse

Import `timingSafeEqual` from `../../utils/buffer` and follow the factory validation and `WWW-Authenticate` challenge construction in `src/middleware/basic-auth/index.ts`.

- **Applies to:** `src/middleware/**`

---

### Fatal request rejections throw HTTPException instead of silent responses or raw Error

### Context

Applications register global `app.onError` handlers to log, format, or customize error responses. When a middleware or validator returns an ad-hoc `c.text(..., 401)` or throws a plain `Error`, `app.onError` either never sees the rejection or collapses it into a 500 Internal Server Error.

### Decision

Fatal request rejections in middlewares and validators (400 malformed payloads, 401/403 authentication or origin failures, 413 payload limits, 429/503 policy rejections) MUST throw `new HTTPException(status, options)` from `src/http-exception.ts`; when custom response headers or structured bodies are required (such as `WWW-Authenticate` or `Retry-After`), construct a `Response` and pass `{ res }`.

### Why

- `HTTPException` carries a typed `ContentfulStatusCode` and optional `Response` through `app.onError` while still rendering a clean default `Response` via `getResponse()`.
- Factory configuration errors (missing required options at setup time) still throw synchronous `Error` so misconfiguration fails fast at startup rather than per request.
- Rejected: returning `c.text('Unauthorized', 401)` directly in auth/security middlewares — bypasses centralized error telemetry.

### Consequences

- Every request-time rejection path in `src/middleware/**` and `src/validator/**` must import `HTTPException` from `src/http-exception.ts`.

### Reuse

Import `HTTPException` from `../../http-exception` (or `../http-exception`) and follow `src/middleware/basic-auth/index.ts` when attaching custom headers via `{ res }`.

- **Applies to:** `src/http-exception.ts`, `src/middleware/**`, `src/validator/**`

---

### Middleware module augmentations keep bare relative specifiers in src and rewrite .js in emitted .d.ts

### Context

Middlewares that extend `ContextVariableMap` or other core Hono interfaces use TypeScript `declare module` augmentation. Under `moduleResolution: NodeNext`, consumers need a `.js` extension (e.g. `'../../index.js'`) in the published `.d.ts` files, but Deno fails type-checking (`TS2664`) if `src/` references `'../../index.js'` where no `.js` file exists.

### Decision

Any `declare module` augmentation inside `src/middleware/**` MUST target the bare relative source specifier (e.g. `declare module '../..'` for `src/middleware/<name>/index.ts`), NEVER `'../../index.js'`. The `.js` extension MUST be rewritten only in emitted `.d.ts` files via `addExtensionToModuleAugmentationInDts` in `build/dts-plugins.ts`, and every middleware that adds a `ContextVariableMap` or core module augmentation MUST be covered by a fixture test in `build/declaration-emit.test.ts`.

### Why

- Deno resolves `src/` TypeScript files directly without built `.js` artifacts; writing `'../../index.js'` in `src/` breaks `deno test` / `deno check` with `TS2664`.
- Rewriting the specifier during `.d.ts` emit keeps both Deno source checks and downstream `NodeNext` TypeScript consumers working cleanly.
- Rejected: writing `declare module '../../index.js'` directly in `src/` — breaks Deno type-checking.
- Rejected: leaving `'../..'` un-rewritten in emitted `.d.ts` — fails to augment `hono` under `moduleResolution: NodeNext`.

### Consequences

- Adding or changing module augmentation in any middleware requires using bare `'../..'` in `src/` and verifying emitted `.d.ts` resolution in `build/declaration-emit.test.ts` (under `build/fixtures/`).

### Reuse

Follow `addExtensionToModuleAugmentationInDts` in `build/dts-plugins.ts` and existing fixtures in `build/declaration-emit.test.ts` (see `src/middleware/jwt/index.ts` for the `declare module '../..'` pattern).

- **Applies to:** `src/middleware/**`, `build/**`

---

### Built-in middlewares stay isolated, named, and non-mutating on options

### Context

Each middleware under `src/middleware/<name>/` is published as an independent subpath export (`hono/<name>`). Tight coupling between middlewares inflates tree-shaken bundles, anonymous arrow handlers obscure stack traces, and mutating caller-supplied option objects causes subtle bugs when options are reused across routes.

### Decision

Middlewares under `src/middleware/<name>/` MUST NOT import from sibling `src/middleware/<other>/` directories (extract shared logic to `src/utils/` or `src/helper/` instead). Each factory MUST return a named `async function <name>(c, next)` handler typed as `MiddlewareHandler`, and MUST compute defaults into a new object or local variables rather than mutating the caller's `options` argument.

### Why

- Zero cross-middleware edges keep every `hono/<name>` subpath independently tree-shakable.
- Named handler functions surface clearly in stack traces and `inspectRoutes` diagnostics.
- Rejected: mutating `options.foo = default` in place (an older pattern still seen in a few legacy files) — breaks frozen or shared config objects.

### Consequences

- Shared helpers needed by two middlewares must be promoted to `src/utils/` before reuse.
- New and updated middlewares copy defaults via `{ ...defaults, ...options }` or local `const` bindings.

### Reuse

Follow the `const opts = { ...defaults, ...options } satisfies ...` and `return async function <name>(c, next)` pattern in `src/middleware/cors/index.ts` and `src/middleware/etag/index.ts`.

- **Applies to:** `src/middleware/**`

---

### Request body cache derives representations from cached bytes and reads headers before consuming raw body

### Context

`HonoRequest` supports multiple reads of a request body across middlewares and handlers (`text()`, `arrayBuffer()`, `blob()`, `formData()`, `json()`). Consuming `raw` multiple times fails with `Body already used`, caching parsed JSON objects shares mutable references across callers, and Bun lazily generates multipart `Content-Type` boundaries only before `raw.arrayBuffer()` is consumed.

### Decision

Request body caching in `src/request.ts` (and middlewares/validators interacting with `c.req.bodyCache`) MUST: (1) check whether the requested representation is already cached before deriving from raw bytes (avoiding unhandled rejections when another slot like `formData` was already populated), (2) read `Content-Type` headers *before* consuming `raw.arrayBuffer()` when rebuilding a `Response` for derived representations, and (3) never cache mutable parsed JSON objects in `bodyCache` (parse fresh JSON objects from cached text so callers cannot mutate each other's state).

### Why

- Reading `Content-Type` before `raw.arrayBuffer()` avoids Bun's lazy multipart boundary mismatch (`incorrect MIME type/boundary`).
- Checking the requested cache slot first avoids firing an unhandled rejected `raw.arrayBuffer()` promise when middleware already populated `bodyCache.formData`.
- Parsing fresh JSON from cached text guarantees independent objects for every `c.req.json()` caller.
- Rejected: storing parsed JSON objects directly in `bodyCache.json` — mutations in middleware leak into downstream handlers.

### Consequences

- Code touching `c.req.bodyCache` must never rely on a `json` slot and must preserve header-first reads before consuming raw request bodies.

### Reuse

Follow `#cachedBody` and `bodyCache` handling in `src/request.ts`.

- **Applies to:** `src/request.ts`, `src/validator/**`, `src/middleware/**`

---

### Response-transform middlewares guard HEAD, non-OK, and bodiless statuses safely

### Context

Post-processing middlewares (ETag, compression, caching, pretty-JSON, custom encoders) inspect or replace `c.res` after `await next()`. Reading a body stream without cloning, wrapping a `204`/`304` response with a body, or stripping headers on `HEAD` requests causes runtime stream-locked crashes or RFC 9110 violations.

### Decision

Middlewares that inspect or transform `c.res` after `await next()` MUST: (1) skip non-`ok` responses and bodiless `204`/`304` statuses unless explicitly handling them, (2) preserve computed headers on `HEAD` requests without attaching a response body, (3) read bodies via `res.clone()` when the original body may still be returned, and `await res.body?.cancel()` before replacing `c.res`, and (4) retain RFC 9110 `RETAINED_304_HEADERS` (`cache-control`, `content-location`, `date`, `etag`, `expires`, `vary`) when emitting `304 Not Modified`.

### Why

- Canceling discarded `ReadableStream` bodies prevents resource leaks in Workers, Deno, and Node `undici`.
- Handling `HEAD` symmetrically with `GET` keeps caches and proxies consistent.
- Rejected: reading `await c.res.arrayBuffer()` unconditionally — locks the stream even when the transform decides not to rewrite the response.

### Consequences

- Post-response middlewares must test `HEAD`, `204`, non-`2xx`, and streaming responses explicitly.

### Reuse

Follow `res.clone()`, `await res.body?.cancel()`, and `RETAINED_304_HEADERS` in `src/middleware/etag/index.ts` and `HEAD` handling in `src/middleware/compress/index.ts`.

- **Applies to:** `src/middleware/**`

---

### Vary headers are always appended, never overwritten

### Context

Multiple middlewares (CORS, compression, language negotiation, custom API-versioning, caching) condition responses on different request headers. Calling `c.header('Vary', 'Origin')` or `c.res.headers.set('Vary', ...)` erases `Vary` directives set by downstream routes or sibling middlewares, causing CDN cache poisoning.

### Decision

Any middleware whose response varies by a request header (`Origin`, `Accept-Encoding`, `Accept-Language`, `Authorization`, `Access-Control-Request-Headers`, or custom negotiation headers) MUST append via `c.header('Vary', headerName, { append: true })` or `c.res.headers.append('Vary', headerName)` — never `set('Vary', ...)` — and MUST apply the `Vary` header after `await next()` (or directly on early-return preflight responses).

### Why

- `append: true` preserves every `Vary` token emitted by inner handlers and outer middlewares.
- Applying `Vary` after `await next()` ensures downstream `c.res` replacements do not discard the header.
- Rejected: reading, splitting, deduplicating, and calling `set('Vary', ...)` manually unless deduplicating an already-present token — plain `append` avoids clobbering concurrent middlewares.

### Consequences

- Tests for header-dependent middlewares should verify that a pre-existing `Vary` value from a downstream route is preserved alongside the middleware's token.

### Reuse

Follow `c.header('Vary', 'Origin', { append: true })` and `c.res.headers.append('Vary', ...)` in `src/middleware/cors/index.ts`.

- **Applies to:** `src/middleware/**`
