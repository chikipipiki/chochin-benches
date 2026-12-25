# Hono Architecture Overview

Hono is a Web-Standard TypeScript web framework engineered to run without modification across edge isolates, serverless functions, container runtimes, and browsers. Rather than abstracting away HTTP behind Node-specific streams (`IncomingMessage` / `ServerResponse`) or bundling heavy polyfills, Hono builds directly on the Fetch API (`Request`, `Response`, `Headers`), Web Streams (`ReadableStream`, `TransformStream`), Web Crypto (`crypto.subtle`), and standard URL and encoding primitives.

This document walks through Hono's design philosophy, public presets, runtime compatibility matrix, layered dependency graph, end-to-end request/response lifecycle, TypeScript generic flow, error-handling semantics, and the major v4→v5 structural shifts that shape the codebase today.

> **See also:** [Request Lifecycle Guide](guides/request-lifecycle.md) for a step-by-step execution trace, [Utilities & Internals](utils-and-internals.md) for `src/utils/` and `HonoRequest` body-caching mechanics, [Security Guide](security.md) for framework-wide invariants, [Build & Packaging](build-and-packaging.md) for ESM exports and `.d.ts` emit, and [Testing Guide](testing.md) for verification workflows.

---

## Design Philosophy

Three engineering constraints govern every feature and refactor in Hono:

1. **Portability by construction:** Every route handler, middleware, helper, utility, validator, and router in `src/` must execute identically across Cloudflare Workers, Deno, Bun, Fastly Compute, AWS Lambda, Vercel, Netlify, Service Workers, and Node.js.
2. **Zero runtime dependencies:** `package.json` carries zero runtime `dependencies`. Eliminating third-party runtime packages prevents supply-chain drift, avoids transitive version conflicts in downstream monorepos, and keeps cold-start bundle sizes small and auditable.
3. **Predictable hot-path performance:** Routing, path extraction, header inspection, and context creation happen on every request. Hono favors precompiled dispatch tables, zero-allocation match tuples, and linear-time character scans over reflection, dynamic regex compilation, or deep abstraction layers.

### Web Standards Only Across `src/`

Edge runtimes such as `workerd` (Cloudflare Workers), Fastly Compute, and Deno Deploy do not expose Node globals or Node builtin modules by default. Accordingly, everything under `src/` builds strictly on Web Standard APIs:

- **HTTP & URLs:** `Request`, `Response`, `Headers`, `URL`, `URLSearchParams`
- **Cryptography:** `crypto.subtle` and `crypto.getRandomValues` (wrapped by `src/utils/crypto.ts`, `src/utils/buffer.ts`, and `src/utils/jwt/`)
- **Streaming & encoding:** `ReadableStream`, `TransformStream`, `WritableStream`, `TextEncoder`, `TextDecoder` (wrapped by `src/utils/stream.ts` and `src/utils/encode.ts`)

Importing `node:*` modules is forbidden across `src/` with a single documented exception: `src/middleware/context-storage/**` (which integrates with `node:async_hooks` `AsyncLocalStorage` where supported). Outside of that middleware, platform-specific `node:*` imports and runtime globals (`Deno`, `Bun`, `caches`, `WebSocketPair`) belong strictly inside standalone runtime adapter packages under `adapters/**` (formerly `src/adapter/` prior to v5).

Do not write conditional `require('node:...')` or dynamic `import('node:...')` fallbacks inside core, middlewares, or helpers. Static bundlers targeting Cloudflare Workers and browser bundles analyze conditional imports eagerly and either fail the build or emit broken shims. Similarly, never read `process.env` directly anywhere inside `src/`: on Cloudflare Workers and edge isolates, environment bindings arrive per request on `c.env` rather than via a global `process` object. Always detect the active runtime and read environment bindings exclusively through `getRuntimeKey()` and `env(c)` in `src/helper/adapter/index.ts`.

---

## Presets and Public Entry Points

Hono publishes three top-level application presets under `src/preset/` alongside 70+ tree-shakable subpath exports (`hono/cors`, `hono/jwt`, `hono/client`, `hono/streaming`, `hono/jsx`, `hono/validator`, `hono/cookie`, etc.). All three presets instantiate the exact same `HonoBase` class from `src/hono-base.ts`, differing only in which default router they pass into the constructor:

| Preset Import | Source File | Default Router | Bundle Footprint | Best Suited For |
|---|---|---|---|---|
| `hono` | `src/index.ts` → `src/hono.ts` | `SmartRouter([RegExpRouter, TrieRouter])` | Medium (~14 KB min) | General-purpose APIs, full-stack SSR apps, Cloudflare Workers, Bun, Deno, Node servers |
| `hono/tiny` | `src/preset/tiny.ts` | `PatternRouter` | Smallest (~11 KB min) | Size-constrained edge bundles, browser Service Workers, embedded workers |
| `hono/quick` | `src/preset/quick.ts` | `LinearRouter` | Small | Ultra-short-lived serverless functions that boot, match one request, and exit |

Applications with specialized requirements can also pass any `Router<T>` instance explicitly:

```ts
import { Hono } from 'hono'
import { TrieRouter } from 'hono/router/trie-router'

// Use TrieRouter directly if routes must be added dynamically after traffic starts
const app = new Hono({ router: new TrieRouter() })
```

---

## Runtime Compatibility Matrix

Because `HonoBase` exposes a standard Fetch signature—`app.fetch(request, env?, executionCtx?)`—integrating with a hosting runtime mostly comes down to invoking `app.fetch` and wiring optional platform features (static asset readers, WebSocket upgrades, and client connection info):

| Runtime / Platform | Adapter Package | Entry Mechanism | Env Source (`env(c)`) | Static Files (`serveStatic`) | WebSockets |
|---|---|---|---|---|---|
| Cloudflare Workers | `@hono/cloudflare-workers` (`adapters/cloudflare-workers`) | `export default app` | `c.env` bindings | Workers Assets / KV | `WebSocketPair` via `upgradeWebSocket` |
| Cloudflare Pages | `@hono/cloudflare-pages` (`adapters/cloudflare-pages`) | `handle(app)` Pages Function | `c.env` bindings | Pages Assets | Platform native |
| Deno | `@hono/deno` (`adapters/deno`) | `Deno.serve(app.fetch)` | `Deno.env.toObject()` | `Deno.open` | `Deno.upgradeWebSocket` |
| Bun | `@hono/bun` (`adapters/bun`) | `export default app` / `Bun.serve` | `Bun.env` / `process.env` | `Bun.file` | `Bun.serve` `websocket` |
| Node.js | `@hono/node-server` (external repo) | HTTP/1.1 & HTTP/2 server adapter | `process.env` | FS stream adapter | `@hono/node-ws` |
| AWS Lambda | `@hono/aws-lambda` (`adapters/aws-lambda`) | `handle(app)` / `streamHandle(app)` | `process.env` + `c.env.event` | — | API Gateway WS (external) |
| AWS Lambda@Edge | `@hono/lambda-edge` (`adapters/lambda-edge`) | `handle(app)` CloudFront event | `c.env` | — | — |
| Vercel | `@hono/vercel` (`adapters/vercel`) | `handle(app)` Edge / Serverless | `process.env` | Vercel static routing | — |
| Netlify | `@hono/netlify` (`adapters/netlify`) | `handle(app)` Edge / Functions | `Netlify.env` / `process.env` | Netlify static routing | — |
| Service Worker | `@hono/service-worker` (`adapters/service-worker`) | `fire(app)` / `handle(app)` `FetchEvent` | — | Cache API | — |
| Fastly Compute | Direct (`app.fetch`) | `addEventListener('fetch', ...)` | Fastly ConfigStore / `c.env` | — | — |
| Ant Runtime | `@hono/ant` (`adapters/ant`) | Platform bridge | Runtime env | — | — |

See [Runtime Adapters](subsystems/adapters.md), [Edge & Native Fetch Adapters](subsystems/edge-adapters.md), and [Writing Adapters](guides/writing-adapters.md) for platform-specific translation rules and adapter package conventions.

---

## Layered Architecture and Dependency Graph

Hono maintains a strict directed acyclic graph (DAG) across its modules. Dependencies flow strictly downward, and sibling packages within isolated domains (`src/middleware/<name>/`, `adapters/<platform>/`) never import each other.

```text
  =====================================================================
  LAYER 4: STANDALONE RUNTIME ADAPTERS (adapters/<platform>/)
  ---------------------------------------------------------------------
  adapters/aws-lambda | adapters/bun | adapters/deno | adapters/vercel
  adapters/cloudflare-workers | adapters/lambda-edge | adapters/ant ...
    * Isolated per platform: NEVER import sibling adapters/<other>/
    * Confines node:* and runtime globals (Deno, Bun, caches) to edge
    * Translates native events/streams <-> Web Request / Response
  =====================================================================
                                 |
                                 | app.fetch(req, env, executionCtx)
                                 v
  =====================================================================
  LAYER 3: CORE APPLICATION (src/hono-base.ts, context.ts, request.ts)
  ---------------------------------------------------------------------
  HonoBase        - Route registration, sub-app composition (.route,
                    .basePath, .mount), fetch/request dispatch,
                    HEAD->GET fallback, error/notFound delegation
  Context         - Per-request state (req, res, var, env, executionCtx),
                    staged headers, response builders, finalized flag
  HonoRequest     - Wrapper around raw Request: param(), query(),
                    header(), multi-read bodyCache (#cachedBody),
                    validated data store (c.req.valid)
  HTTPException   - Typed ContentfulStatusCode error with optional { res }
  compose         - Onion-model async middleware runner
  =====================================================================
           |                 |                  |                 |
           v                 v                  v                 v
  =====================================================================
  LAYER 2: SUBSYSTEMS (Independently Tree-Shakable Subpaths)
  ---------------------------------------------------------------------
  src/router/       src/middleware/    src/helper/       src/jsx/
  RegExp, Trie,     cors, etag, jwt,   adapter, cookie,  SSR, streaming,
  Smart, Pattern,   basic-auth, ...    proxy, streaming, context, dom
  Linear            [Zero sibling      ssg, websocket
  [Depends ONLY on   middleware        ---------------------------------
   router.ts +       imports!]         src/validator/    src/client/ (hc)
   src/utils/]                         validator()       [Root types +
                                                          src/utils/ ONLY;
                                                          browser-safe!]
  =====================================================================
                                 |
                                 v
  =====================================================================
  LAYER 1: LEAF STATELESS UTILITIES (src/utils/)
  ---------------------------------------------------------------------
  url | cookie | html | body | mime | crypto | buffer | encode |
  stream | accept | jwt | types | headers | filepath | http-status
    * ZERO upward imports into Layers 2, 3, or 4
    * Pure / stateless per request (no mutable module-level request caches)
    * Strictly Web Standard APIs
  =====================================================================
```

### Enforced Module Boundaries

| Directory | May Import From | Must Never Import From |
|---|---|---|
| `src/utils/**` | Other `src/utils/**`, root types (`src/types.ts`, `src/http-exception.ts`) | `src/middleware/`, `src/router/`, `src/helper/`, `src/jsx/`, `src/client/`, `src/validator/`, `adapters/` |
| `src/router/**` | `src/router.ts`, `src/router/utils.ts`, `src/utils/**` | `Context`, `src/middleware/`, `src/helper/`, `src/jsx/`, `adapters/` |
| `src/middleware/<name>/**` | Core types & `HTTPException`, `src/utils/**`, `src/helper/**` | Any sibling `src/middleware/<other>/**` |
| `src/client/**` | Root type modules, `src/utils/**` | `src/middleware/`, `src/router/`, `src/helper/`, `adapters/`, `HTTPException`, `node:*` |
| `adapters/<platform>/**` | Public `hono` exports, its own platform APIs/globals | Any sibling `adapters/<other>/**` |

When two middlewares, two helpers, or two adapters share platform-agnostic logic (for example, base64 encoding, header normalization, MIME lookup, or static-file path traversal), promote that logic downward into `src/utils/`, `src/helper/`, or a shared core middleware rather than adding a horizontal edge.

---

## End-to-End Request and Response Lifecycle

To make the internal pipeline concrete, trace what happens when a `POST /api/v1/orders/42` request arrives at a Hono app using `cors()`, `jwt()`, `validator('json', ...)`, a route handler, and `etag()` / `timing()` (for an in-depth stage-by-stage breakdown of `#dispatch`, `compose`, `Context`, and `HonoRequest`, see [docs/guides/request-lifecycle.md](guides/request-lifecycle.md)):

```text
  Incoming HTTP Request: POST /api/v1/orders/42
        │
        ▼
  ┌──────────────────────────────────────────────────────────────────┐
  │ 1. Adapter Boundary (event-driven platforms only)                │
  │    - Sanitizes non-ASCII headers ([^\x00-\x7F]) before `Headers` │
  │    - Preserves raw/base64 body bytes                             │
  │    - Constructs Web Request and calls `app.fetch(req, env, ctx)` │
  └──────────────────────────────┬───────────────────────────────────┘
                                 │
                                 ▼
  ┌──────────────────────────────────────────────────────────────────┐
  │ 2. Path Extraction & Method Normalization (src/hono-base.ts)     │
  │    - Calls `getPath(request)` from `src/utils/url.ts`            │
  │      (O(n) char scan; avoids `new URL()` allocation on hot path) │
  │    - For `HEAD` requests, matches `GET` routes if needed and     │
  │      strips the response body at finalization                    │
  └──────────────────────────────┬───────────────────────────────────┘
                                 │
                                 ▼
  ┌──────────────────────────────────────────────────────────────────┐
  │ 3. Router Dispatch (src/router/)                                 │
  │    - `router.match('POST', '/api/v1/orders/42')` -> `Result<H>`  │
  │    - On first request, compiled routers (`SmartRouter` /         │
  │      `RegExpRouter`) freeze `add()` and compile dispatch tables  │
  │    - Returns zero-alloc tuple: `[ [timing, cors, jwt, validator, │
  │      handler], paramStash ]` in exact registration order         │
  └──────────────────────────────┬───────────────────────────────────┘
                                 │
             ┌───────────────────┴───────────────────┐
             │ Single handler, zero middlewares?     │ Multiple handlers matched
             ▼                                       ▼
  ┌─────────────────────────────┐      ┌─────────────────────────────────────┐
  │ Direct Fast Path            │      │ 4. Middleware Onion (src/compose.ts)│
  │ Invokes handler directly    │      │   before next():                    │
  │ without allocating compose  │      │     timing -> start clock           │
  │ closures (common for small  │      │     cors   -> check Origin          │
  │ health/static endpoints)    │      │     jwt    -> verify token via      │
  └──────────────┬──────────────┘      │               Web Crypto, set var   │
                 │                     │     validator -> normalize media    │
                 │                     │               type, parse JSON/form │
                 │                     │   handler:                          │
                 │                     │     reads `c.req.valid('json')`,    │
                 │                     │     returns `c.json(order, 201)`    │
                 │                     │   after next():                     │
                 │                     │     cors   -> append Vary: Origin   │
                 │                     │     timing -> write Server-Timing   │
                 └──────────┬──────────┴──────────────────┬──────────────────┘
                            │                             │
                            │ Any middleware/handler throws (e.g. HTTPException 401/400)
                            │                             ▼
                            │           ┌─────────────────────────────────────┐
                            │           │ 5. Error Handling (`app.onError`)   │
                            │           │    - Captures error into `c.error`  │
                            │           │    - Calls `app.onError(err, c)`    │
                            │           │    - Default handler calls          │
                            │           │      `err.getResponse()` for        │
                            │           │      `HTTPException`, else 500      │
                            │           │    - Outer middlewares after next() │
                            │           │      still run (e.g. cors, logger)  │
                            │           └─────────────────┬───────────────────┘
                            ▼                             ▼
  ┌──────────────────────────────────────────────────────────────────┐
  │ 6. Response Finalization & Adapter Translation                   │
  │    - If `!c.finalized`, runs `app.notFound(c)` (default 404)     │
  │    - Returns Web `Response` to runtime                           │
  │    - Event adapters extract `Set-Cookie` via `getSetCookie()`,   │
  │      preserve base64 binary bodies, and decode UTF-8 text with   │
  │      `new TextDecoder('utf-8', { ignoreBOM: true })`             │
  └──────────────────────────────────────────────────────────────────┘
```

### `HEAD` and `OPTIONS` Handling

- **`HEAD` requests:** When an incoming `HEAD` request arrives and no explicit `HEAD` handler matches (or `GET` routes handle the path), `HonoBase` dispatches through the matching `GET` route so status codes and headers are computed identically, and strips the response body so `HEAD` never transmits a payload. Post-response middlewares (`etag`, `compress`) must likewise preserve computed headers on `HEAD` without attaching a body.
- **`OPTIONS` requests:** Handled explicitly by registered `app.options(...)` routes or middlewares such as `cors()` that short-circuit preflight requests with `204 No Content` and appropriate `Access-Control-*` and `Vary` headers.

### Context Finalization and Header Staging

`Context` (`src/context.ts`) separates **staged headers** (`#headers`) from **finalized responses** (`c.res` + `c.finalized`):

- Calling `c.header('X-Foo', 'bar')` *before* a response is returned stages the header in `#headers`. When the handler later calls `c.text(...)`, `c.json(...)`, `c.html(...)`, `c.body(...)`, or `c.newResponse(...)`, `Context` merges `#headers` into the newly created `Response`.
- Calling `c.header('Vary', 'Origin', { append: true })` *after* `await next()` (once `c.finalized === true`) appends directly onto `c.res.headers`.
- If a route handler returns a raw `new Response(...)` without calling `c.newResponse(...)`, headers staged *before* `await next()` may not be merged automatically unless the middleware applies them *after* `await next()`. That is why header-decorating middlewares (such as `cors`, `secureHeaders`, and `timing`) apply response headers after `await next()`.

---

## TypeScript Generics and Sub-App Composition

Hono's type system tracks bindings, context variables, route schemas, and base paths across modular applications using three generic parameters on `Hono<E, S, BasePath>`:

```ts
type AppEnv = {
  Bindings: {
    DB: D1Database
    JWT_SECRET: string
  }
  Variables: {
    userId: string
  }
}

const ordersApp = new Hono<AppEnv>()
  .get('/:id', (c) => {
    const db = c.env.DB         // typed as D1Database
    const user = c.get('userId') // typed as string
    return c.json({ id: c.req.param('id'), user })
  })

const app = new Hono<AppEnv>()
  .basePath('/api/v1')
  .route('/orders', ordersApp)

export type AppType = typeof app
```

### Composing Sub-Applications (`basePath`, `route`, `mount`)

| Method | Runtime Mechanism | `onError` / `notFound` Behavior | Typical Use Case |
|---|---|---|---|
| `app.basePath('/api')` | Returns a shallow clone sharing `this.router` with a prepended path prefix | Shares parent's handlers | Versioning or grouping endpoints in one module |
| `app.route('/users', subApp)` | Flattens all routes from `subApp` into `app.router` at registration time (zero extra dispatch hops per request) | Preserves custom `notFound`/`onError` installed on `subApp` when customized, otherwise uses parent's | Splitting large APIs into domain modules while preserving `hc<AppType>` inference |
| `app.mount('/legacy', fetchFn)` | Wraps any Fetch-compatible `(req) => Response` handler and rewrites the request path prefix | Delegated completely to `fetchFn` | Embedding another framework, GraphQL server, or legacy WinterCG handler |

---

## Error Handling Architecture

Hono draws a sharp line between **startup misconfiguration** and **request-time rejection**:

- **Startup / factory misconfiguration:** Missing required options or invalid configuration passed to a middleware or helper factory (for example, omitting credentials in `basicAuth` or passing a non-string secret) throws a synchronous `Error` during app setup so bad configuration fails fast at boot.
- **Fatal request rejections:** Middlewares and validators rejecting a request (`400` malformed JSON/FormData, `401`/`403` authentication or origin failures, `413` body-limit breaches, `429`/`503` policy rejections) throw `new HTTPException(status, options)` from `src/http-exception.ts`. When custom headers (`WWW-Authenticate`, `Retry-After`) or structured response bodies are required, construct a `Response` and pass `{ res }`.
- **Centralized observation via `app.onError`:** Every thrown `HTTPException` and unexpected error flows through `app.onError(err, c)`. Applications can log, meter, or reformat all errors in one handler while Hono's default error handler renders `err.getResponse()` for `HTTPException` and `500 Internal Server Error` for unknown errors.

---

## Isolate Concurrency and Runtime Lifecycle Notes

Unlike traditional thread-per-request servers, edge isolates (Cloudflare Workers, Deno Deploy) and single-threaded event loops (Bun, Node.js) interleave hundreds of concurrent requests inside one shared module scope:

- **No mutable module-level request caches:** `src/utils/` stays strictly stateless, and async JSX `Context.Provider` isolates state per render tree rather than pushing onto a shared global stack across `await` boundaries.
- **Background tasks (`executionCtx.waitUntil`):** On Cloudflare Workers, background work started inside a handler (logging, analytics, cache writes) must be registered with `c.executionCtx.waitUntil(promise)` so the isolate does not terminate the promise once the `Response` finishes streaming.
- **Stream cleanup:** Long-lived streaming responses (`stream`, `streamText`, `streamSSE`) must always close in `finally` and retain `Context` via `WeakMap<ReadableStream, Context>` (preventing premature teardown on Bun without leaking memory). Discarded `Response` bodies in post-response middlewares must be canceled with `await res.body?.cancel()`. See [Streaming & WebSockets](subsystems/streaming-and-websockets.md) and [Caching & Compression](subsystems/caching-and-compression.md) for full lifecycle details.

---

## v4 → v5 Structural Evolution

Contributors migrating from Hono v4 (or reviewing older blog posts and snippets) should note three architectural changes introduced in Hono v5:

1. **Standalone runtime adapters (`#5499`):** Runtime adapters moved out of `src/adapter/*` into standalone `@hono/*` packages under `adapters/*`. Core `src/` stays strictly runtime-neutral, while `src/helper/adapter/index.ts` remains in core as the single centralized `getRuntimeKey()` / `env(c)` entry point.
2. **ESM-only distribution (`#5114`, `#5519`):** Hono v5 dropped CommonJS (`dist/cjs/`) builds and removed `typesVersions` from `package.json`. Public subpaths declare ESM-only `types` and `default` entries in `package.json` `exports` and mirror into `jsr.json` for JSR consumers.
3. **Hardened v5 security and caching invariants:** Signed cookies bind cookie name and value with a `0xFF` domain separator (`signedData(name, value)`) to prevent cross-cookie replay and legacy v4 collisions; JWT verification strictly requires explicit caller-supplied algorithms and canonical unpadded base64url; `HonoRequest` body caching checks target cache slots first, captures `Content-Type` before consuming `raw.arrayBuffer()`, and never caches mutable parsed JSON objects.

---

## Documentation Navigation Index

### Core Architecture & Engineering Guides

| Guide | Topics Covered |
|---|---|
| [docs/utils-and-internals.md](utils-and-internals.md) | `src/utils/` leaf inventory (`url`, `mime`, `filepath`, `body`, `cookie`, `headers`, `buffer`, `encode`, `stream`, `html`, `jwt`); `HonoBase`/`Context` internals; `HonoRequest` body cache mechanics |
| [docs/security.md](security.md) | Threat model; Web Crypto & explicit JWT `alg`; canonical base64url; timing-safe secrets; prototype pollution; ReDoS avoidance; filepath traversal defenses; case-insensitive media types & escaped dynamic `RegExp` |
| [docs/build-and-packaging.md](build-and-packaging.md) | v4→v5 ESM-only packaging; `package.json` `exports` & `jsr.json`; `tsdown`/`vp pack` & `build/dts-plugins.ts` augmentation rewriting; `publint` & declaration-emit tests |
| [docs/testing.md](testing.md) | Local Vitest, `tsc`, and `tsx` workflows; `app.request()` testing patterns; cross-router test matrices; debugging recipes; per-subsystem regression checklists |

### Contributor Guides

| Guide | Topics Covered |
|---|---|
| [docs/guides/request-lifecycle.md](guides/request-lifecycle.md) | Deep walkthrough of `#dispatch`, path extraction, `router.match`, `compose` onion execution, `Context` finalization, `HEAD` handling, and `app.onError` recovery |
| [docs/guides/writing-middleware.md](guides/writing-middleware.md) | End-to-end guide to designing, typing, augmenting, testing, and publishing built-in and application middlewares |
| [docs/guides/writing-adapters.md](guides/writing-adapters.md) | End-to-end guide to creating standalone `@hono/*` runtime adapters, boundary translation, static assets, WebSockets, and ambient types |

### Subsystem Guides

| Guide | Topics Covered |
|---|---|
| [docs/subsystems/routers.md](subsystems/routers.md) | `RegExpRouter`, `TrieRouter`, `SmartRouter`, `PatternRouter`, and `LinearRouter` algorithms; `Router<T>` contract; zero-alloc `Result<T>` tuples; lazy compilation freeze; uniform pattern validation & conservative fast-router rejection |
| [docs/subsystems/middleware.md](subsystems/middleware.md) | `compose` onion execution; production middleware ordering; sibling isolation & named factories; `HTTPException`; auth & `timingSafeEqual`; response transforms (`HEAD`/`204`/`304`/streams); `Vary` appending; `.d.ts` module augmentations |
| [docs/subsystems/auth-and-security-middleware.md](subsystems/auth-and-security-middleware.md) | `basic-auth`, `bearer-auth`, `jwt`, `jwk`, `cors`, `csrf`, `secure-headers`, `ip-restriction`, `body-limit`, and `timeout` configuration and security invariants |
| [docs/subsystems/caching-and-compression.md](subsystems/caching-and-compression.md) | `etag`, `compress`, `cache`, `serve-static`, conditional `304`/`HEAD` semantics, stream cloning/cancellation, and `Vary` composition |
| [docs/subsystems/helpers.md](subsystems/helpers.md) | Helper catalog; `getRuntimeKey()`/`env(c)` without DOM globals; cookie prefix security & `0xFF` name-bound signed cookies; reverse proxy hop-by-hop stripping; streaming & SSE; WebSockets and SSG |
| [docs/subsystems/streaming-and-websockets.md](subsystems/streaming-and-websockets.md) | `stream`, `streamText`, `streamSSE`, `StreamingApi` backpressure, CR/LF metadata validation, `hono/websocket` (`defineWebSocketHelper`, `WSContext`), and `hono/css` |
| [docs/subsystems/client-and-validator.md](subsystems/client-and-validator.md) | End-to-end RPC type inference; `hc` proxy mechanics; `DetailedError`; host-override SSRF protection; class-preserving `deepMerge`; `validator()` media-type matching & null-prototype accumulation |
| [docs/subsystems/jsx.md](subsystems/jsx.md) | `StringBuffer` SSR pipeline; default HTML escaping & `raw()`; `Array.isArray` traversal; streaming `<Suspense>` & `renderToReadableStream`; per-tree async `Context.Provider` isolation; `jsxRenderer` |
| [docs/subsystems/jsx-dom.md](subsystems/jsx-dom.md) | Client-side `hono/jsx/dom` reconciler, hooks, portals, view transitions, `memo`, and hybrid SSR + client islands |
| [docs/subsystems/adapters.md](subsystems/adapters.md) | Standalone `@hono/*` package architecture; per-platform isolation & local ambient types; API Gateway/ALB/Lambda@Edge event translation; non-ASCII header sanitization; multi-valued `Set-Cookie`; binary/BOM preservation |
| [docs/subsystems/edge-adapters.md](subsystems/edge-adapters.md) | Native Fetch & edge deployments across Cloudflare Workers/Pages, Deno, Bun, Vercel, Netlify, Fastly Compute, and Service Workers |


---

## Core Public API Reference

### `HonoBase` Methods (`src/hono-base.ts`)

| Method / Property | Purpose |
|---|---|
| `app.get / post / put / delete / patch / options / all(path, ...handlers)` | Registers route handlers and route-scoped middlewares; returns narrowed `Hono` type carrying the updated `Schema` for `hc` RPC inference |
| `app.on(method \| methods[], path \| paths[], ...handlers)` | Registers custom or multi-method routes (including RFC `QUERY` and WebDAV methods) |
| `app.use(path?, ...middlewares)` | Registers `METHOD_NAME_ALL` middleware across a path pattern (defaults to `'*'`) |
| `app.route(path, subApp)` | Flattens a sub-application's routes into the parent router under `path` with zero extra runtime hops |
| `app.basePath(path)` | Returns a shallow clone sharing the same router with a prepended route prefix |
| `app.mount(path, fetchHandler, options?)` | Delegates requests under `path` to an external Fetch-compatible handler |
| `app.onError(handler)` | Installs the error handler `(err, c) => Response \| Promise<Response>` invoked for `HTTPException` and uncaught throws |
| `app.notFound(handler)` | Installs the fallback `404` handler `(c) => Response \| Promise<Response>` invoked when `!c.finalized` |
| `app.fetch(request, env?, executionCtx?)` | Standard Web Fetch entry point invoked by runtimes and adapters |
| `app.request(input, init?, env?, executionCtx?)` | Convenience wrapper over `fetch` resolving relative URLs against `http://localhost` (ideal for tests and SSG) |
| `app.routes` | Introspection array of registered `{ path, method, handler, basePath }` descriptors used by `hono/dev` and `hono/ssg` |

### `Context` API (`src/context.ts`)

| Member | Purpose |
|---|---|
| `c.req` | `HonoRequest` wrapper exposing `raw`, `path`, `method`, `url`, `param()`, `query()`, `queries()`, `header()`, `json()`, `text()`, `arrayBuffer()`, `blob()`, `formData()`, `parseBody()`, `valid()` |
| `c.res` | Current `Response` object (lazily initialized if accessed before a handler returns) |
| `c.finalized` | Boolean indicating whether a response has already been produced in the pipeline |
| `c.error` | Error captured during middleware/handler execution (observable by outer middlewares after `await next()`) |
| `c.env` | Runtime environment bindings passed as the second argument to `app.fetch` |
| `c.executionCtx` | Runtime `ExecutionContext` (`waitUntil`, `passThroughOnException`) on platforms like Cloudflare Workers |
| `c.set(key, val)` / `c.get(key)` / `c.var` | Type-safe per-request variable storage backed by a lazily allocated `Map` |
| `c.header(name, value, { append? })` | Stages or sets/appends a response header; pass `{ append: true }` for multi-valued headers (`Set-Cookie`, `Vary`) |
| `c.status(code)` | Sets the default status code for subsequent response builders |
| `c.text / json / html / body / redirect / newResponse` | Response builders that merge staged headers and status into a standard Web `Response` |
| `c.render(content, props?)` / `c.setRenderer(fn)` | Invokes the active layout renderer (used by `hono/jsx-renderer`) |

---

## `onError` and `notFound` Behavior in Nested Sub-Apps

When splitting a large service into modular sub-apps mounted with `app.route('/api', apiApp)`, error and 404 handling follows a predictable rule:

- **`app.onError`:** By default, a sub-app mounted via `.route()` delegates uncaught errors to the **parent** app's `onError` handler so a single global error formatter handles the whole API. If you specifically customize `apiApp.onError(...)` on the sub-app, Hono respects that customization for errors originating inside `apiApp`.
- **`app.notFound`:** A customized `notFound` handler should generally be registered on the **root** app (because `router.match()` runs once across the flattened route table and falls through to the root `notFoundHandler` when no route matches). If a sub-app needs a scoped JSON 404 (for example, returning JSON for `/api/*` while returning HTML for everything else), inspect `c.req.path` inside the root `app.notFound` handler or register a trailing `apiApp.all('*', ...)` fallback route.

```ts
const app = new Hono()

app.route('/api', apiApp)
app.route('/docs', docsApp)

app.notFound((c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'Not Found', path: c.req.path }, 404)
  }
  return c.html('<h1>404 — Page Not Found</h1>', 404)
})

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return err.getResponse()
  }
  console.error('Unhandled error:', err)
  return c.json({ error: 'Internal Server Error' }, 500)
})
```

---

## Minimal Deployment Entry Points Across Runtimes

Because the application object (`app`) stays completely identical across platforms, switching deployment targets only changes the outer 3–5 line entry file:

```ts
// Cloudflare Workers (wrangler)
export default app

// Deno
Deno.serve(app.fetch)

// Bun
export default {
  port: 3000,
  fetch: app.fetch,
}

// AWS Lambda (using @hono/aws-lambda)
import { handle } from '@hono/aws-lambda'
export const handler = handle(app)

// Vercel / Netlify / Cloudflare Pages
import { handle } from '@hono/vercel'
export const GET = handle(app)
export const POST = handle(app)
```
