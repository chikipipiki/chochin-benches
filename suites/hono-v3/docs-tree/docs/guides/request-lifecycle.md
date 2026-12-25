# Request Lifecycle and Dispatch Guide

Every HTTP request handled by Hono passes through four tightly coordinated modules in core: the **preset entry point** (`src/hono.ts`, `src/preset/*`), the **application kernel** (`src/hono-base.ts`), the **middleware composer** (`src/compose.ts`), and the **per-request context** (`src/context.ts`). Understanding how these four pieces interact—especially the single-handler fast path, lazy `Context` allocation, `HEAD` delegation, sub-app error scoping, and onion unwinding—is essential when diagnosing latency regressions, middleware ordering bugs, or subtle `Response` mutation errors.

---

## End-to-End Request Flow

When a runtime or adapter invokes `app.fetch(request, env, executionCtx)`, `HonoBase.#dispatch` orchestrates the request from raw Web `Request` to finalized Web `Response`:

```text
  Runtime / Adapter
    │
    │ app.fetch(request, env, executionCtx)
    ▼
  ┌──────────────────────────────────────────────────────────────────────┐
  │ 1. Method & Path Extraction (HonoBase.#dispatch)                     │
  │    - If method === 'HEAD', recursively dispatch as 'GET' and strip   │
  │      the response body via `new Response(null, { status, headers })` │
  │    - Extract pathname via `this.getPath(request)` (`src/utils/url`)  │
  │      without allocating a `new URL()` object on the hot path         │
  │    - Query `this.router.match(method, path)` -> `[handlers, stash]`  │
  └──────────────────────────────┬───────────────────────────────────────┘
                                 │
          ┌──────────────────────┴──────────────────────┐
          │ matchResult[0].length === 1                 │ matchResult[0].length > 1
          │ (Single-Handler Fast Path)                  │ (Multi-Handler Onion Path)
          ▼                                             ▼
  ┌─────────────────────────────────────┐  ┌─────────────────────────────────────────┐
  │ Direct Invocation (No compose())    │  │ compose(matched, errorHandler,          │
  │ - Allocate lazy `Context`           │  │         notFoundHandler)                │
  │ - Call `handler(c, next)` directly  │  │ - Tracks monotonically increasing index │
  │ - Sync return -> Response with ZERO │  │ - Rejects duplicate `next()` calls      │
  │   Promise or async closure!         │  │ - Saves/restores `c.req.routeIndex` in  │
  │ - Async return -> `.then`/`.catch`  │  │   `.finally()` on every layer           │
  │   preserving `c.finalized`,         │  │ - Normalizes non-Error throws via       │
  │   `errorHandler`, `notFoundHandler` │  │   `toError(err)` preserving `{ cause }` │
  └──────────────────┬──────────────────┘  └────────────────────┬────────────────────┘
                     │                                          │
                     └────────────────────┬─────────────────────┘
                                          ▼
  ┌──────────────────────────────────────────────────────────────────────┐
  │ 2. Finalization & Response Emission (Context)                        │
  │    - If `!c.finalized`, fall through to `this.notFoundHandler(c)`    │
  │    - Materialize `c.res` (direct `new Response(text)` fast path for  │
  │      simple `c.text()` calls; header merging & cloning if mutated)   │
  │    - Return Web Standard `Response` (or `Promise<Response>`)         │
  └──────────────────────────────────────────────────────────────────────┘
```

---

## Inside `HonoBase.#dispatch` (`src/hono-base.ts`)

`HonoBase` is designed around a simple empirical reality: most production endpoints either match a single route handler (health checks, static JSON APIs, micro-endpoints) or a small chain of middlewares ending in a route handler. Optimizing the common case without breaking parity with the general case drives the entire dispatch implementation.

### The Single-Handler Fast Path

When `this.router.match(method, path)` returns `matchResult` where `matchResult[0].length === 1`, `HonoBase.#dispatch` bypasses `compose()` completely:

```ts
// Conceptual flow inside HonoBase.#dispatch (src/hono-base.ts)
if (matchResult[0].length === 1) {
  let res: Response | Promise<Response>
  try {
    res = matchResult[0][0][0][0](c, async () => {
      c.res = await this.notFoundHandler(c)
    })
  } catch (err) {
    return this.#handleError(err, c)
  }

  return res instanceof Promise
    ? res
        .then((resolved: Response | undefined) =>
          resolved || (c.finalized ? c.res : this.notFoundHandler(c))
        )
        .catch((err: Error) => this.#handleError(err, c))
    : res ?? (c.finalized ? c.res : this.notFoundHandler(c))
}
```

Why this matters in practice:

- **Zero async allocation for synchronous handlers:** A handler such as `app.get('/health', (c) => c.text('ok'))` executes synchronously from entry to exit—no `compose()` closure array, no `async` state machine, and no `Promise` allocation. On edge runtimes like Cloudflare Workers and Bun, avoiding per-request async frames yields substantial throughput and p99 latency gains.
- **Strict behavioral parity:** Even on the fast path, `HonoBase` passes a synthetic `next` callback that delegates to `this.notFoundHandler(c)`. If a lone middleware calls `await next()` with no downstream route handler, `c.res` receives the `404` response just as it would inside `compose()`. Likewise, synchronous throws, rejected promises, `c.finalized` checks, and `this.#handleError` mirror the multi-handler pipeline identically.
- **Maintaining parity during refactors:** Any change to error handling, `notFoundHandler` fallback, or `c.finalized` resolution in `src/hono-base.ts` must update *both* the single-handler fast path and the `compose()` path together.

### `HEAD` Delegation to `GET`

HTTP requires `HEAD` responses to carry the exact same status code and response headers (`Content-Type`, `Content-Length`, `ETag`, `Cache-Control`, `Vary`) as the corresponding `GET` response, with an empty body.

Rather than forcing applications to register duplicate `.get(...)` and `.head(...)` routes—or duplicating header computation logic—`HonoBase.#dispatch` intercepts incoming `HEAD` requests directly:

1. Dispatches the request internally as `'GET'` so all `GET` routes, middlewares, `etag()`, and `compress()` handlers execute and compute full headers.
2. Strips the payload at the boundary by returning `new Response(null, { status: res.status, statusText: res.statusText, headers: res.headers })`.

Because the body is stripped after route execution, note two practical implications for middleware and handler authors:
- Post-response middlewares (such as `etag` and `compress`) still inspect `c.req.method === 'HEAD'` where needed to avoid unnecessary streaming compression work while preserving identical headers.
- If an endpoint performs expensive body-only computation (such as streaming gigabytes from object storage), check `if (c.req.method === 'HEAD')` inside the handler to short-circuit body generation while setting the same headers.

---

## Modular Routing: `.basePath()` vs. `.route()` vs. `.mount()`

Large Hono codebases split routes across domain modules. `HonoBase` provides three distinct composition primitives with very different ownership, router-sharing, and error-handling semantics:

| Primitive | Router & `routes` Ownership | Sub-App `onError` Preservation | Typical Use Case |
|---|---|---|---|
| `app.basePath('/v1')` | Clones via `#clone()` sharing the **same** `router` and `routes` array reference while updating `_basePath` | Shared parent `errorHandler` | Grouping prefixed routes inside a single module |
| `app.route('/users', subApp)` | Flattens `subApp.routes` into the parent `router` at registration time | Preserves custom `subApp.errorHandler` via scoped wrapper; unwrapped when default | Splitting domain sub-apps into separate files with full `hc` RPC type inference |
| `app.mount('/ext', fetchFn)` | Registers a catch-all prefix handler that rewrites the URL and invokes `fetchFn` | Fully owned by external `fetchFn` | Embedding third-party Fetch frameworks or legacy handlers |

### How `.basePath()` Shares State via `#clone()`

Calling `const api = app.basePath('/api/v1')` creates a lightweight clone of the `HonoBase` instance via `#clone()` that updates `_basePath` while pointing `router` and `routes` at the **exact same underlying references** as `app`:

```ts
const app = new Hono()
const v1 = app.basePath('/api/v1')

// Mutating `v1` registers routes directly on `app.router` and `app.routes`!
v1.get('/status', (c) => c.json({ ok: true }))
// `app.request('/api/v1/status')` -> 200 { "ok": true }
```

Because `.basePath()` shares the parent `router` and `routes` array directly:
- You do **not** need to call `app.route('/', v1)` afterward—routes added to `v1` are immediately live on `app`.
- Mutating routes on a `.basePath()` view mutates the parent application directly. Do not construct a `.basePath()` view expecting an isolated copy of the route table.

### How `.route()` Scopes Sub-App Error Handlers Without Hot-Path Overhead

When mounting a domain sub-app with `app.route('/billing', billingApp)`, `HonoBase` iterates over `billingApp.routes` and registers each route directly onto the parent `router` (inheriting the parent router instance so `RegExpRouter` compiles one flat dispatch table across the entire app).

Error-handler scoping follows a strict zero-overhead rule:

1. **Default `errorHandler` (zero wrapper):** If `billingApp.errorHandler` is still Hono's default error handler (`errorHandler`), `.route()` registers each sub-app handler **unwrapped** on the parent router. Uncaught errors flow to the parent `app.onError`, and single-handler routes retain the full zero-async dispatch fast path.
2. **Custom `errorHandler` (scoped wrapper):** Only when `billingApp.onError(...)` has been explicitly installed does `.route()` wrap each sub-app handler in an async error-scoping closure:
   - Saves the current `c.errorHandler` into a local variable.
   - Assigns `c.errorHandler = subApp.errorHandler` before invoking the sub-app handler.
   - Restores the saved `c.errorHandler` inside a `finally` block.
   - Tags the wrapper function with `[COMPOSED_HANDLER]: originalHandler` so inspection helpers (`inspectRoutes`, `showRoutes` in `hono/dev`) can unwrap and display the original handler metadata cleanly.

```ts
// Conceptual scoping behavior inside HonoBase.route() when subApp installed custom onError
const wrapper: H = async (c, next) => {
  const prevErrorHandler = c.errorHandler
  c.errorHandler = subApp.errorHandler
  try {
    return await handler(c, next)
  } finally {
    c.errorHandler = prevErrorHandler
  }
}
wrapper[COMPOSED_HANDLER] = handler
```

Restoring `c.errorHandler` inside `finally` is critical: if a parent middleware runs code *after* `await next()` and throws an exception, that exception must be caught by the **parent's** `onError` handler rather than leaking into `billingApp`'s error formatter.

---

## Middleware Composition (`src/compose.ts`)

Whenever a route matches two or more handlers (middlewares + route handler), `HonoBase` hands the matched handler array to `compose(middleware, onError, onNotFound)` in `src/compose.ts`.

### Onion Execution and Invariants

`compose()` drives an indexed recursive `dispatch(i)` loop over the matched `[handler, params]` tuples. Four strict invariants protect downstream execution and error recovery:

```text
  dispatch(0): mwOuter(c, next)
    │  saves prevRouteIndex = c.req.routeIndex
    │  sets c.req.routeIndex = 0
    ├──► calls next() -> dispatch(1): mwInner(c, next)
    │      saves prevRouteIndex = c.req.routeIndex
    │      sets c.req.routeIndex = 1
    │      ├──► calls next() -> dispatch(2): routeHandler(c)
    │      │      returns c.json({ ok: true })
    │      │      c.finalized becomes true; c.res assigned
    │      ◄── returns to mwInner (finally restores routeIndex = 1)
    │      mwInner reads c.req.param() -> sees mwInner's matched params!
    ◄── returns to mwOuter (finally restores routeIndex = 0)
    mwOuter reads c.req.param() -> sees mwOuter's matched params!
```

#### 1. Single `next()` Enforcement

`compose()` maintains a monotonically increasing `index` cursor initialized to `-1`. At the entry of `dispatch(i)`:

```ts
if (i <= index) {
  throw new Error('next() called multiple times')
}
index = i
```

If a buggy middleware accidentally invokes `await next()` twice (for instance, in both a `try` branch and after an `if` without `return`), `compose()` rejects the second call immediately rather than executing downstream route handlers and database mutations twice against a mutated `Context`.

#### 2. Saving and Restoring `context.req.routeIndex`

In Hono, a single request can match multiple route patterns with different path parameters—for example, a middleware on `/orgs/:orgId/*` followed by a route handler on `/orgs/:orgId/projects/:projectId`. `HonoRequest` resolves `c.req.param()` using `context.req.routeIndex` to index into the router's matched parameter table.

Before invoking `dispatch(i + 1)`, `compose()` saves the current `context.req.routeIndex` and restores it inside `.finally()`. This guarantees that:
- An outer middleware calling `c.req.param('orgId')` *after* `await next()` still sees the parameters captured for its own route layer—never polluted by inner route patterns.
- Restoration occurs even when an inner handler throws an error or rejects asynchronously.

#### 3. Normalizing Non-`Error` Throws via `toError()`

JavaScript permits throwing arbitrary values (`throw 'bad input'`, `throw { code: 42 }`, `throw null`). Allowing raw non-`Error` values to propagate directly into `app.onError(err, c)` breaks error handlers that inspect `err.message`, `err.stack`, or `'getResponse' in err`.

Whenever any layer throws or rejects, `compose()` passes the caught value through `toError(err)`:

```ts
const toError = (err: unknown): Error => {
  if (err instanceof Error) {
    return err
  }
  return new Error(typeof err === 'string' ? err : String(err), { cause: err })
}
```

Every `app.onError(err, c)` handler is guaranteed to receive a real `Error` instance, while preserving the original thrown primitive or object on `err.cause` for structured logging or inspection.

#### 4. Response Assignment Guard (`!context.finalized || isError`)

When a middleware or handler returns a `Response`, `compose()` assigns `context.res = res` **only** when `context.finalized === false || isError`:

- **`!context.finalized`:** Prevents an outer middleware that inadvertently returns a fallback value from clobbering a response already finalized by an inner route handler.
- **`isError`:** Allows `onError(err, c)` to replace an already-finalized or partially constructed `context.res` when an error occurs later in the pipeline (for example, inside a post-`next()` middleware).
- **Intentional post-`next()` replacement:** Middlewares that legitimately transform or replace `c.res` *after* `await next()` (such as `etag`, `compress`, or `pretty-json`) MUST assign `c.res = newResponse` directly rather than returning `newResponse` from the middleware function. Returning a `Response` after `await next()` when `c.finalized` is already `true` is silently ignored by design.

```ts
// WRONG: returning a new Response after `await next()` will be ignored when c.finalized is true
app.use('*', async (c, next) => {
  await next()
  return new Response('replaced', { status: 200 }) // ignored!
})

// RIGHT: assign c.res directly when replacing a finalized response
app.use('*', async (c, next) => {
  await next()
  const body = await c.res.text()
  c.res = new Response(body.toUpperCase(), c.res)
})
```

---

## Lazy `Context` Allocation and Immutable Response Handling (`src/context.ts`)

`Context` is allocated on every single HTTP request. Keeping its constructor cheap and making header edits safe across immutable Fetch `Response` objects are two of the subtler mechanics in `src/context.ts`.

### Lazy Private Fields

The `Context` constructor stores only the raw `Request` and minimal dispatch metadata (`env`, `executionCtx`, `matchResult`). All heavier per-request structures are instantiated lazily via private fields on first access:

| Private Field | Public Accessor | When Allocated | Why Lazy Allocation Matters |
|---|---|---|---|
| `#req` | `c.req` | First read of `c.req` | Endpoints that ignore request inputs (`c.text('ok')`) never allocate a `HonoRequest` wrapper |
| `#var` | `c.set` / `c.get` / `c.var` | First call to `c.set(...)` | Routes without middleware state avoid allocating a `Map` on every request |
| `#preparedHeaders` | `c.header(...)` (pre-finalization) | First call to `c.header(...)` before response creation | Avoids allocating a `Record<string, string | string[]>` or `Headers` when no custom headers are staged |
| `#res` | `c.res` | First response builder call or explicit read of `c.res` | Avoids constructing a throwaway `new Response()` before the route handler produces one |

### The `c.text()` Direct Fast Path

When a handler calls `c.text('hello')` without prior `c.header(...)` calls, without `c.status(...)`, without extra response arguments, and before `this.finalized` is `true`, `Context.text()` skips `#newResponse()` header merging completely and returns `new Response(text)` directly. This pairs with `HonoBase`'s single-handler fast path to keep trivial plaintext endpoints at near-raw-Fetch throughput.

### Cloning Finalized Responses and Merging Headers

In Cloudflare Workers, Deno, and Bun, `Response` objects returned by upstream `fetch()` calls (such as reverse proxies or KV/R2 fetches) have **immutable `Headers`** (`guard: "immutable"`). Calling `res.headers.set(...)` on an immutable `Response` throws a synchronous `TypeError: Can't modify immutable headers`.

`Context` makes header mutation uniform across runtimes in two places:

#### 1. Calling `c.header()` After `this.finalized`

When a post-`next()` middleware calls `c.header('X-Frame-Options', 'DENY')` or `c.header('Vary', 'Origin', { append: true })` after `c.finalized === true`:

- If `this.#res` is present and `!this.#res.bodyUsed`, `Context` clones `this.#res` into a fresh mutable `Response` (`new Response(this.#res.body, this.#res)`) before applying the header edit.
- **Caveat on consumed bodies:** Once `this.#res.bodyUsed === true`, the stream can no longer be cloned into a new `Response`. Any middleware that inspects or drains a response body must either clone `c.res.clone()` beforehand or finalize all `c.header(...)` calls before draining the stream.

#### 2. Replacing `c.res` When `this.#res` Already Exists

Reading `c.res` *before* a handler returns lazily materializes `this.#res` (for example, if a middleware inspects `c.res.headers` prior to `await next()`). When a handler or middleware later executes `c.res = incomingRes` while `this.#res` already exists:

1. `Context` clones `incomingRes` so its headers are mutable.
2. It merges headers from the prior `this.#res` into the new response **without overwriting `content-type`** (preserving the replacement response's media type).
3. It preserves multiple `Set-Cookie` headers separately via `headers.getSetCookie()` rather than flattening them into a comma-joined string (which would corrupt `Expires=Wed, 21 Oct ...` attributes).

```ts
// Safe across immutable upstream fetch() responses:
app.use('*', async (c, next) => {
  await next()
  // Even if the route returned `await fetch('https://upstream.example')`,
  // `c.header()` clones `#res` automatically when `!bodyUsed` so this never throws TypeError:
  c.header('X-Proxy-By', 'hono')
  c.header('Vary', 'Origin', { append: true })
})
```

> **Subtle pitfall:** Avoid reading `c.res` speculatively *before* `await next()` unless you actually need it. Reading `c.res` eagerly materializes `#res` and switches future `c.res = ...` assignments onto the header-merging clone path, adding allocation overhead on the hot path.

---

## Preset Selection Guide (`hono` vs. `hono/tiny` vs. `hono/quick`)

Hono separates application behavior from router strategy cleanly: `HonoBase` (`src/hono-base.ts`) is completely **router-less**, and each entry preset (`src/hono.ts`, `src/preset/tiny.ts`, `src/preset/quick.ts`) is a thin ~20-line subclass of `HonoBase` whose sole job is binding `this.router` inside its constructor.

Presets never add extra runtime methods or override `#dispatch`, `.route()`, or error handling. Every application-level API lives exclusively in `HonoBase`, guaranteeing identical middleware, context, and error semantics across all three presets while enabling bundlers to dead-code-eliminate unused routers completely.

| Preset | Source File | Bound Router Strategy | Cold Start | Steady-State Match | Bundle Size | Ideal Target |
|---|---|---|---|---|---|---|
| `hono` | `src/hono.ts` | `options.router ?? new SmartRouter({ routers: [new RegExpRouter(), new TrieRouter()] })` | Compiles regex table on first request | Fastest ($O(1)$ compiled regex dispatch) | Medium | Long-lived servers (Bun, Deno, Node), Cloudflare Workers, general APIs & SSR |
| `hono/tiny` | `src/preset/tiny.ts` | `new PatternRouter()` | Instant (zero compile) | Moderate (linear pattern scan) | Smallest (tree-shakes `RegExpRouter`, `TrieRouter`, `SmartRouter`) | Size-constrained edge bundles, browser Service Workers, small embedded workers |
| `hono/quick` | `src/preset/quick.ts` | `new SmartRouter({ routers: [new LinearRouter(), new TrieRouter()] })` | Instant (zero upfront regex compilation) | Fast for small/one-shot invocations; full pattern coverage via `TrieRouter` fallback | Small | Ephemeral serverless functions (AWS Lambda / Vercel cold starts that serve a handful of requests per isolate) |

### Constructor Comparison

```ts
// src/hono.ts (default)
export class Hono<E extends Env = BlankEnv, S extends Schema = BlankSchema, BasePath extends string = '/'>
  extends HonoBase<E, S, BasePath> {
  constructor(options: HonoOptions<E> = {}) {
    super(options)
    this.router =
      options.router ??
      new SmartRouter({
        routers: [new RegExpRouter(), new TrieRouter()],
      })
  }
}

// src/preset/tiny.ts (minimum bundle size; locks PatternRouter)
export class Hono<...> extends HonoBase<...> {
  constructor(options: HonoOptions<E> = {}) {
    super(options)
    this.router = new PatternRouter()
  }
}

// src/preset/quick.ts (zero upfront regex compile + full pattern fallback)
export class Hono<...> extends HonoBase<...> {
  constructor(options: HonoOptions<E> = {}) {
    super(options)
    this.router = new SmartRouter({
      routers: [new LinearRouter(), new TrieRouter()],
    })
  }
}
```

### Choosing the Right Preset

1. **Start with `hono` (default):** `SmartRouter` uses `RegExpRouter` for nearly all real-world route tables and falls back seamlessly to `TrieRouter` if an exotic route pattern is registered. It is also the only preset that accepts an explicit `{ router }` override in its constructor.
2. **Switch to `hono/quick` for cold-start-dominated serverless functions:** When an AWS Lambda or serverless isolate boots, serves 1–5 requests, and freezes, `LinearRouter` avoids compiling a large multi-route regex up front while pairing with `TrieRouter` inside `SmartRouter` so complex route patterns still match accurately.
3. **Switch to `hono/tiny` when every kilobyte counts:** Importing `hono/tiny` lets esbuild/Rollup/Wrangler tree-shake `RegExpRouter`, `TrieRouter`, and `SmartRouter` completely out of the output bundle. Note that `hono/tiny` and `hono/quick` intentionally bind their preset router directly in the constructor so bundlers never pull in `RegExpRouter`.
4. **Adding a new preset:** If a future workload warrants another router composition, follow `src/hono.ts`, `src/preset/tiny.ts`, and `src/preset/quick.ts`: subclass `HonoBase` strictly to bind `this.router` and place any shared runtime behavior in `src/hono-base.ts`.

---

## Tracing and Troubleshooting Lifecycle Bugs

| Symptom | Likely Root Cause | Resolution |
|---|---|---|
| `Error: next() called multiple times` | A middleware invoked `next()` twice (e.g., forgot `return` after `if (...) { await next() }`) | Ensure every code path calls `await next()` at most once |
| Post-`next()` middleware returns a `Response` that is silently ignored | `c.finalized` is already `true` after `await next()`, so `compose()` ignores returned responses | Assign `c.res = newResponse` directly instead of returning it |
| `TypeError: Can't modify immutable headers` on proxy response | Middleware mutated `res.headers` directly on a `fetch()` response instead of using `c.header(...)` or cloning | Use `c.header(name, val)` (which clones `#res` when `!bodyUsed`) or construct `new Response(res.body, res)` first |
| `c.header()` fails after reading `c.res` | `c.res.bodyUsed` is already `true`, preventing `Context` from cloning `#res` | Finalize headers before draining `c.res.body`, or read from `c.res.clone()` |
| Sub-app `onError` triggers for errors in a parent middleware | Custom wrapper forgot to restore `c.errorHandler` or error occurred before sub-app unwound | Verify `.route()` is used (restores `c.errorHandler` in `finally`) and check middleware registration order |
| Outer middleware sees wrong `c.req.param()` after `await next()` | Custom composer bypassed `src/compose.ts` without saving/restoring `c.req.routeIndex` | Use `compose()` from `src/compose.ts` or `composeHandlers()` from `hono/handler` |
| `HEAD` response missing `ETag` or carrying unexpected body | Custom handler short-circuited `HEAD` early or post-response middleware attached a body on `HEAD` | Let `HonoBase` dispatch `HEAD` through `GET` and keep post-response `HEAD` bodies `null` |
| Calling `app.basePath('/api')` then `app.route('/', api)` registers duplicate routes | `.basePath()` already shares `app.router` and `app.routes` via `#clone()` | Register routes directly on the `.basePath()` view without re-mounting it with `.route()` |

---

## Deep Dive: Header Staging, Status Precedence, and Response Builders

Because `Context` allocates `#preparedHeaders` and `#res` lazily, the sequence in which middlewares and handlers call `c.header(...)`, `c.status(...)`, `c.text(...)`, `c.json(...)`, or `c.res = ...` directly controls which internal path executes:

| Operation | When `c.finalized === false` | When `c.finalized === true` |
|---|---|---|
| `c.header('X-Trace', '1')` | Allocates `#preparedHeaders` (if null) and stages `'x-trace': '1'` | Clones `#res` (when `!bodyUsed`) and mutates `headers.set('X-Trace', '1')` |
| `c.header('Vary', 'Origin', { append: true })` | Appends into `#preparedHeaders` array without overwriting existing values | Clones `#res` (when `!bodyUsed`) and calls `headers.append('Vary', 'Origin')` |
| `c.status(201)` | Stores pending `#status = 201` for next response builder | No effect on already-finalized `#res` (replace `c.res` if status must change) |
| `c.text('ok')` (no status/headers/args) | Direct fast path: `new Response('ok')` with zero `#preparedHeaders` or `Headers` merge | Merges staged/existing headers via `#newResponse()` |
| `c.json(data, 202)` | Explicit status `202` overrides `#status`; merges `#preparedHeaders` + `Content-Type: application/json` | Same; merges with existing `#res` headers while preserving new `Content-Type` |
| `c.res = incomingRes` | Sets `#res = incomingRes` directly when `#res` was never materialized | Clones `incomingRes`, merges prior `#res` headers without overwriting `content-type`, preserves all `set-cookie` entries via `getSetCookie()` |

### Multi-Cookie Merging Walkthrough

Consider an authentication middleware that sets two cookies via `c.header('Set-Cookie', ..., { append: true })` before calling `await next()`, followed by a route handler that returns a proxied `Response` from `fetch()`:

```ts
app.use('/session/*', async (c, next) => {
  await next()
  c.header('Set-Cookie', '__Host-sid=abc; Path=/; Secure; HttpOnly; Expires=Wed, 21 Oct 2026 07:28:00 GMT', {
    append: true,
  })
  c.header('Set-Cookie', 'theme=dark; Path=/; Max-Age=86400', { append: true })
})

app.get('/session/profile', async (c) => {
  // Even if `c.res` was already materialized earlier, assigning a fresh Response
  // merges prior headers without overwriting `content-type` and keeps both
  // `Set-Cookie` headers separate via `getSetCookie()`.
  return c.json({ user: 'ada' })
})
```

If an application instead replaces `c.res` manually inside a post-`next()` middleware, always preserve existing headers cleanly via `new Headers(c.res.headers)` (which keeps multi-valued `Set-Cookie` intact) rather than `Object.fromEntries(c.res.headers)` (which collapses duplicate keys).

---

## Deep Dive: Testing Dispatch Parity, `compose()` Unwinding, and Sub-App Scoping

When modifying `src/hono-base.ts`, `src/compose.ts`, or `src/context.ts`, verify four lifecycle invariants explicitly with colocated Vitest tests:

```ts
import { Hono } from '../hono'
import { HTTPException } from '../http-exception'

describe('request lifecycle invariants', () => {
  it('restores c.req.routeIndex for outer middlewares after inner route unwinds', async () => {
    const observed: string[] = []
    const app = new Hono()

    app.use('/orgs/:orgId/*', async (c, next) => {
      observed.push(`before:${c.req.param('orgId')}`)
      await next()
      // routeIndex was restored in finally(), so outer middleware still sees its own params
      observed.push(`after:${c.req.param('orgId')}`)
    })

    app.get('/orgs/:orgId/repos/:repo', (c) => {
      observed.push(`handler:${c.req.param('repo')}`)
      return c.text('ok')
    })

    const res = await app.request('/orgs/honojs/repos/hono')
    expect(res.status).toBe(200)
    expect(observed).toEqual(['before:honojs', 'handler:hono', 'after:honojs'])
  })

  it('normalizes non-Error throws via toError() with original cause preserved', async () => {
    let received: Error | undefined
    const app = new Hono()

    app.onError((err, c) => {
      received = err
      return c.text(err.message, 500)
    })

    app.use('*', async (_c, next) => {
      await next()
    })
    app.get('/boom', () => {
      throw { code: 'E_CUSTOM' }
    })

    const res = await app.request('/boom')
    expect(res.status).toBe(500)
    expect(received).toBeInstanceOf(Error)
    expect(received?.cause).toEqual({ code: 'E_CUSTOM' })
  })

  it('scopes mounted sub-app custom onError without leaking into parent middlewares', async () => {
    const app = new Hono()
    app.onError((_err, c) => c.text('parent-error', 500))

    const billing = new Hono()
    billing.onError((_err, c) => c.text('billing-error', 502))
    billing.get('/charge', () => {
      throw new Error('gateway down')
    })
    billing.get('/ok', (c) => c.text('charged'))

    app.use('/billing/ok', async (_c, next) => {
      await next()
      // Runs AFTER sub-app unwound and restored c.errorHandler in finally
      throw new Error('parent post-next failure')
    })

    app.route('/billing', billing)

    const subErr = await app.request('/billing/charge')
    expect(subErr.status).toBe(502)
    expect(await subErr.text()).toBe('billing-error')

    const parentErr = await app.request('/billing/ok')
    expect(parentErr.status).toBe(500)
    expect(await parentErr.text()).toBe('parent-error')
  })

  it('handles HEAD symmetrically with GET and strips the body', async () => {
    const app = new Hono()
    app.get('/ping', (c) => {
      c.header('X-Version', '5')
      return c.text('pong')
    })

    const head = await app.request('/ping', { method: 'HEAD' })
    expect(head.status).toBe(200)
    expect(head.headers.get('X-Version')).toBe('5')
    expect(await head.text()).toBe('')
  })
})
```

---

## See Also

- [Architecture Overview](../ARCHITECTURE.md) — Layered dependency DAG, TypeScript generic flow, and core public API reference
- [Routers Subsystem](../subsystems/routers.md) — `RegExpRouter`, `TrieRouter`, `SmartRouter`, `PatternRouter`, and `LinearRouter` matching mechanics
- [Middleware Subsystem](../subsystems/middleware.md) — Production middleware ordering, `HTTPException`, and post-response transform rules
- [Utilities and Core Internals](../utils-and-internals.md) — `HonoRequest` multi-read `bodyCache`, `src/utils/url.ts`, and leaf stateless utilities
