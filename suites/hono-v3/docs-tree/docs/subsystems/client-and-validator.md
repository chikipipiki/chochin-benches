# RPC Client (`src/client/`) and Request Validator (`src/validator/`)

Hono achieves zero-codegen, end-to-end TypeScript safety across the HTTP boundary by pairing two subsystems:

1. **Server-side validation (`src/validator/`):** Extracts, parses, and validates incoming `json`, `form`, `query`, `param`, `header`, and `cookie` targets, attaching typed validated outputs to `c.req.valid(...)` and encoding input/output schemas into the app's TypeScript `Schema` generic.
2. **Client-side typed RPC (`src/client/`):** Exports `hc<AppType>(baseUrl, options)`—a tiny ES `Proxy`-based Fetch wrapper that reads the server's exported `AppType` purely at compile time and provides autocomplete for paths, route params, query strings, request bodies, status codes, and response JSON payloads.

Even though they share a compile-time type contract, they operate in very different runtime environments: `src/validator/` runs on the server alongside `HonoRequest` and `HTTPException`, while `src/client/` is routinely bundled into browser applications (React, Vite, Next.js, SvelteKit) as well as server-to-server callers.

> **See also:** [Security Engineering Guide](../security.md) for host-override SSRF, prototype pollution, media-type normalization, and escaped dynamic `RegExp` rules; [Utilities & Internals](../utils-and-internals.md) for `HonoRequest` `bodyCache` and `src/utils/body.ts`; [Request Lifecycle Guide](../guides/request-lifecycle.md); [Middleware Subsystem](middleware.md); and [Testing Guide](../testing.md).

---

## End-to-End Type Flow

```text
  SERVER (Cloudflare Workers / Deno / Bun / Node)      CLIENT (Browser / Edge / Node)
  ───────────────────────────────────────────────      ──────────────────────────────
  const routes = app.post(                             import type { AppType } from './server'
    '/orgs/:orgId/posts',                              import { hc, parseResponse } from 'hono/client'
    validator('json', (v, c) => ...),
    (c) => {                                           const client = hc<AppType>('https://api.example.com')
      const body = c.req.valid('json')                 const res = await client.orgs[':orgId'].posts.$post({
      if (!body.title) {                                 param: { orgId: 'acme' },
        return c.json({ error: 'missing' }, 400)         json: { title: 'Launch' },
      }                                                })
      return c.json({ id: 'p_1' }, 201)
    }                                                  // Option A: Discriminate by HTTP status
  )                                                    if (res.status === 201) {
                                                         const created = await res.json() // { id: string }
  export type AppType = typeof routes                  }
                                                       // Option B: Unwrap or throw DetailedError
                                                       const data = await parseResponse(res)
```

Because the client imports `AppType` with `import type`, zero server runtime code crosses into the frontend bundle—as long as `src/client/**` strictly enforces its own browser-bundleable import boundary.

---

## The Typed RPC Client (`src/client/`)

### Browser-Bundleable Dependency Boundary

`hono/client` is imported directly by browser frontends. Pulling server-only modules into `src/client/` bloats client JavaScript bundles and risks importing server-only APIs.

- **`src/client/**` MUST import ONLY from root type modules and `src/utils/**`.**
- Never import from `src/middleware/`, `src/router/`, `src/helper/`, `adapters/` (or legacy `src/adapter/`), `src/http-exception.ts` (`HTTPException`), or `node:*`.

Server-side `HTTPException` represents throwing an HTTP response inside a server handler; client-side non-`ok` responses are a distinct concept handled via `DetailedError` (see below).

### Proxy Mechanics: How `hc` Turns Property Accesses Into Requests

At runtime, `hc(baseUrl, options)` (`src/client/client.ts`) contains zero knowledge of the server's route tree—all route structure exists solely in TypeScript types. Internally, `hc` returns a lightweight recursive `Proxy`:

```text
  client.orgs[':orgId'].posts.$post({ param: { orgId: 'acme' }, json: { title: 'Hi' } })
         │
         ├─► 1. Property accesses accumulate immutable path segments:
         │       ['orgs', ':orgId', 'posts']
         ├─► 2. Terminal method `$post` triggers request construction:
         │       a. Join `baseUrl` + segments via `mergePath` (linear trailing-slash trim)
         │       b. Replace `:orgId` via `replaceUrlParam` (escaped RegExp + host-override guard)
         │       c. Append query string via `buildSearchParams`
         │       d. Serialize body (`json`, `form` as FormData or URLSearchParams)
         │       e. Merge `hc` default `init` + call-level `init` via `deepMerge`
         │          (preserving `Headers`, `AbortSignal`, `Agent`, etc.)
         └─► 3. Invoke `fetch(url, init)` and return typed `ClientResponse`
```

### Supported Terminal Methods and Helpers

| Method / Helper | Module | Behavior |
|---|---|---|
| `$get`, `$post`, `$put`, `$patch`, `$delete`, `$options` | `src/client/client.ts` | Issues HTTP request and returns typed `ClientResponse` |
| `$url(args?)` | `src/client/client.ts` | Builds and returns a standard `URL` object without sending a request (handy for `<a href>` or SWR/React Query keys) |
| `$ws(args?)` | `src/client/client.ts` | Opens a typed WebSocket connection (`ws:` / `wss:`) |
| `parseResponse(res)` | `src/client/utils.ts` | Parses JSON or text on `res.ok`, throws `DetailedError` on `!res.ok` |
| `fetchRP(input, init?)` | `src/client/fetch-result-please.ts` | Fetch wrapper that throws `DetailedError` on non-`ok` responses |
| `InferRequestType<T>` / `InferResponseType<T, Status?>` | `src/client/types.ts` | Extracts typed request arguments and response payloads for a specific endpoint |

### URL Building, Dynamic RegExp Escaping, and Host-Override Prevention

Because applications frequently pass user-controlled strings into `hc` route parameters (`param: { id: userInput }`), URL assembly in `src/client/utils.ts` (`replaceUrlParam`, `mergePath`) enforces three critical invariants:

1. **Block protocol-relative host override (SSRF / credential theft):**
   Imagine a frontend using a relative base URL `hc('/')` and calling `client[':id'].$get({ param: { id: '/evil.com/steal' } })` or `param: { id: '\\evil.com/steal' }`. Naive parameter substitution turns `/:id` into `//evil.com/steal` or `/\evil.com/steal`. Browsers and Fetch implementations interpret leading `//` (and normalized `/\`) as a **protocol-relative network path** pointing at `https://evil.com`—silently redirecting the request (along with auth headers or cookies) to an attacker host!
   `replaceUrlParam` MUST ensure that a URL that was **not** already a network path before parameter replacement can never become a protocol-relative network path (`//...` or `/\...`) afterward.
2. **Escape regex metacharacters on dynamic parameter keys:**
   Whenever constructing `new RegExp(...)` from route parameter names or keys in `replaceUrlParam`, escape all regex metacharacters first:
   ```ts
   const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
   ```
   Without escaping, parameter names containing `.`, `+`, `*`, `$`, or `(` break URL substitution or allow regex injection.
3. **Avoid backtracking regexes for trailing-slash trimming:**
   Strip trailing slashes using a linear-time backward index loop (`while (end > 0 && str.charCodeAt(end - 1) === 47) end--`) rather than `str.replace(/\/+$/, '')`, guaranteeing $O(n)$ execution on any input length without ReDoS risk (see [Security Engineering Guide](../security.md#avoiding-redos-catastrophic-backtracking)).

### Preserving Class Instances in `deepMerge`

Callers routinely configure default `RequestInit` options on `hc(baseUrl, { init: { credentials: 'include' } })` and supply per-request overrides such as `{ init: { signal: controller.signal, headers: new Headers(...), dispatcher } }`.

A naive `deepMerge` checking `typeof x === 'object'` recursively copies enumerable properties into a fresh `{}` object—destroying `Headers`, `AbortSignal`, `URLSearchParams`, `FormData`, `Blob`, and custom Node/Undici `Agent` class instances by stripping their prototype methods and internal slots.

`deepMerge` in `src/client/utils.ts` MUST recurse **only into plain objects** (`proto === null || Object.getPrototypeOf(proto) === null`), leaving all class instances (`Headers`, `AbortSignal`, `URLSearchParams`, custom agents, etc.) completely untouched.

### Response Unwrapping and `DetailedError`

When callers want automatic error throwing on failed HTTP responses (for example, inside React Query `queryFn` or backend service clients), they use `parseResponse` (`src/client/utils.ts`) or `fetchRP` (`src/client/fetch-result-please.ts`).

Throwing a plain `new Error(res.statusText)` loses the HTTP status code and structured JSON error body sent by the API. Therefore, every response-unwrapping helper under `src/client/**` MUST throw `DetailedError` from `src/client/fetch-result-please.ts` when `!res.ok`, preserving:

- `err.statusCode` — the HTTP status code (`400`, `401`, `404`, `422`, `500`, etc.)
- `err.detail` — structured metadata and parsed response payload
- Clean human-readable diagnostic formatting (`err.message`, `err.logToText()`)

Any future client response helper (for example, NDJSON, text, or streaming response unwrappers) must follow the same `DetailedError` convention.

```ts
import { DetailedError, parseResponse } from 'hono/client'

try {
  const user = await parseResponse(await client.users[':id'].$get({ param: { id: '42' } }))
  console.log(user)
} catch (err) {
  if (err instanceof DetailedError) {
    console.error(`HTTP ${err.statusCode}`, err.detail)
  }
}
```

---

## Request Validation (`src/validator/`)

`validator(target, validationFunc)` (`src/validator/validator.ts`) is Hono's core validation middleware, used both directly and as the engine underneath schema adapters like `@hono/zod-validator`, `@hono/valibot-validator`, and `@hono/arktype-validator`.

### Validation Pipeline

```text
  Incoming Request
        │
        ▼
  validator(target, fn)
        ├─► 1. Extract raw value for `target`:
        │       'json'   -> check stripped lowercase media type (`application/json` / `+json`),
        │                   parse via `c.req.json()`, throw HTTPException(400) on SyntaxError
        │       'form'   -> check stripped lowercase media type (`multipart/form-data` /
        │                   `application/x-www-form-urlencoded`), cache FormData on
        │                   `c.req.bodyCache.formData` via `bufferToFormData`, accumulate
        │                   into `Object.create(null)` using `Object.hasOwn`,
        │                   throw HTTPException(400) on malformed body
        │       'query'  -> `c.req.queries()` (null-proto map)
        │       'param'  -> `c.req.param()`
        │       'header' -> lowercase header map
        │       'cookie' -> `getCookie(c)`
        ├─► 2. Invoke `await fn(value, c)`
        │       - If `fn` returns a `Response` -> short-circuit immediately!
        │       - Otherwise -> `c.req.addValidatedData(target, result)`
        └─► 3. Call `await next()` -> route handler reads typed `c.req.valid(target)`
```

### Mandatory Validator Invariants (`src/validator/validator.ts`)

Every validation path and any new validation target under `src/validator/**` MUST uphold four security and correctness invariants:

1. **Dispatch body parsing by stripped, lowercase media type:**
   Extract the media type via `getMediaType` (`contentType.split(';')[0].trim().toLowerCase()`) before deciding how to parse JSON or form bodies. Never use `contentType.startsWith('application/json')` or case-sensitive comparisons—they miss `+json` vendor media types (`application/problem+json`, `application/vnd.api+json`), fail on mixed-case headers (`Application/JSON; charset=utf-8`), and create content-type smuggling differentials where `validator()` skips a body that `parseBody()` later parses (see [Security Engineering Guide](../security.md#case-insensitive-http-media-types-and-escaped-dynamic-regexp)).
2. **Cache parsed `FormData` on `c.req.bodyCache.formData`:**
   When parsing `'form'` targets, use `bufferToFormData` and populate `c.req.bodyCache.formData` so downstream handlers or chained validators calling `c.req.formData()` or `c.req.parseBody()` never fail with `Body already used`. Always preserve `HonoRequest`'s body-cache rules from [docs/utils-and-internals.md](../utils-and-internals.md#honorequest-and-multi-read-body-caching-srcrequestts) (header-first read before `raw.arrayBuffer()`, checking cache slots before raw bytes, and never introducing a mutable `bodyCache.json` slot).
3. **Accumulate untrusted key-value targets into `Object.create(null)` using `Object.hasOwn`:**
   Form fields, queries, headers, and cookies carry attacker-controlled keys. Allocate target maps with `Object.create(null)` and check duplicate keys via `Object.hasOwn(map, key)` (never plain `{}` or `key in map`) so `__proto__`, `constructor`, and `toString` cannot pollute prototypes or collide with inherited properties.
4. **Throw `HTTPException(400, { message })` on malformed payloads:**
   When JSON parsing or `FormData` decoding fails, throw `new HTTPException(400, { message })` from `src/http-exception.ts` so `app.onError` receives a clean `400 Bad Request` rejection instead of a raw `SyntaxError` / `TypeError` collapsing into `500 Internal Server Error` (see [Request Lifecycle Guide](../guides/request-lifecycle.md) and [Middleware Subsystem](middleware.md#fatal-request-rejections-throw-httpexception)).

### Chaining Multiple Validators on One Route

Multiple `validator()` calls can be chained on a single route, and Hono merges all validated target types onto `c.req.valid(...)`:

```ts
const route = app.put(
  '/users/:id',
  validator('param', (v, c) => {
    if (!/^\d+$/.test(v.id)) return c.text('Invalid ID', 400)
    return { id: Number(v.id) }
  }),
  validator('json', (v, c) => {
    const name = v['name']
    if (typeof name !== 'string' || !name.trim()) return c.text('Invalid name', 400)
    return { name: name.trim() }
  }),
  (c) => {
    const { id } = c.req.valid('param')   // { id: number }
    const { name } = c.req.valid('json')  // { name: string }
    return c.json({ id, name })
  }
)
```

---

## Troubleshooting RPC and Type Inference Performance

- **`hc<AppType>` shows `any` or missing routes:** Make sure you chain route registrations (`const routes = app.get(...).post(...)`) and export `type AppType = typeof routes`. Calling `app.get(...)` as separate statements without capturing the returned narrowed type discards the accumulated `Schema` generic!
- **Slow TypeScript autocomplete in large monorepos:** Split large APIs into modular sub-apps (`usersApp`, `ordersApp`, `billingApp`), mount them via `const routes = app.route('/users', usersApp).route('/orders', ordersApp)`, return explicit narrow DTOs from `c.json(...)` instead of deep ORM query types, and cache `InferRequestType` / `InferResponseType` into named type aliases.
- **Testing `hc` without starting an HTTP server:** Pass `{ fetch: app.request.bind(app) }` (or use `testClient(app)` from `hono/testing`) so RPC client tests run completely in-process against your Hono app.
- **`validator('form', ...)` returning `400` on Bun:** Check that `Content-Type` is read before `raw.arrayBuffer()` inside `HonoRequest` / `bodyCache` so Bun's lazy multipart boundary matches the buffered payload.


---

## Advanced `hc` Usage Patterns

### Dynamic Authentication Headers and Custom `fetch`

`hc(baseUrl, options)` accepts both static header records and async header factories (evaluated before each request, ideal for short-lived OAuth/JWT tokens), as well as a custom `fetch` implementation for retries, tracing, or in-process testing:

```ts
import { hc, parseResponse, DetailedError } from 'hono/client'
import type { AppType } from './server'

const client = hc<AppType>('https://api.example.com', {
  headers: async () => ({
    Authorization: `Bearer ${await getAccessToken()}`,
  }),
  init: {
    credentials: 'include',
  },
  fetch: async (input, init) => {
    const start = performance.now()
    const res = await fetch(input, init)
    console.debug(`[rpc] ${res.status} in ${(performance.now() - start).toFixed(1)}ms`)
    return res
  },
})

// Per-request AbortSignal and custom Headers are preserved intact by deepMerge!
const controller = new AbortController()
const res = await client.posts.$get(
  { query: { page: '1', tag: ['news', 'release'] } },
  {
    init: {
      signal: controller.signal,
      headers: new Headers({ 'X-Trace-Id': 'tr_123' }),
    },
  }
)
```

### Multipart File Uploads, `$url()`, and `$ws()`

- **Multipart uploads via `form`:** Passing a `File` or `Blob` inside `{ form: { title: 'Avatar', file } }` instructs `src/client/client.ts` to encode the request as `FormData` automatically (omitting manual `Content-Type` so `fetch` generates the multipart boundary). When all values are strings, `hc` encodes `application/x-www-form-urlencoded` or `FormData` cleanly.
- **URL generation with `$url()`:** `client.users[':id'].$url({ param: { id: '42' }, query: { tab: 'posts' } })` returns a standard `URL` object without issuing a network request—useful for `<a href>`, `<img src>`, and SWR / TanStack Query cache keys.
- **Typed WebSockets with `$ws()`:** Endpoints registered via `upgradeWebSocket` expose `$ws(args?)`, converting `http:` / `https:` base URLs into `ws:` / `wss:` and returning a `WebSocket` instance.

### Extracting Endpoint Types With `InferRequestType` and `InferResponseType`

When passing RPC handlers or response payloads into React components or helper functions, extract types cleanly once instead of re-spelling DTO interfaces:

```ts
import type { InferRequestType, InferResponseType } from 'hono/client'

const $createPost = client.orgs[':orgId'].posts.$post

type CreatePostInput = InferRequestType<typeof $createPost>
type CreatePostSuccess = InferResponseType<typeof $createPost, 201>
type CreatePostBadRequest = InferResponseType<typeof $createPost, 400>
```

---

## Wrapping `validator()` for Schema Libraries

Third-party schema validators (`@hono/zod-validator`, `@hono/valibot-validator`, `@hono/arktype-validator`, `@hono/typia-validator`) are thin wrappers around Hono's built-in `validator(target, fn)` in `src/validator/validator.ts` and `InferInput` in `src/validator/utils.ts`:

```ts
import { validator } from 'hono/validator'
import type { ValidationTargets } from 'hono/types'

// Pattern used by schema-library validator adapters:
export const schemaValidator = <
  Target extends keyof ValidationTargets,
  TOut,
>(
  target: Target,
  parse: (value: unknown) => { success: true; data: TOut } | { success: false; error: unknown }
) =>
  validator(target, (value, c) => {
    const result = parse(value)
    if (!result.success) {
      return c.json({ error: result.error }, 400)
    }
    return result.data
  })
```

Because `validator()` handles media-type normalization (`contentType.split(';')[0].trim().toLowerCase()`), `bodyCache.formData` caching, null-prototype map accumulation (`Object.create(null)` + `Object.hasOwn`), and `HTTPException(400)` on malformed JSON/FormData centrally, every downstream schema adapter automatically inherits those security and runtime invariants without duplicating parsing code.

---

## Detailed `FormData` and Multipart Behavior in `validator('form', ...)`

When a request arrives with `Content-Type: multipart/form-data; boundary=...` or `application/x-www-form-urlencoded`:

1. `validator('form', ...)` extracts the stripped lowercase media type via `getMediaType` so `Multipart/Form-Data; Boundary=xyz` matches identically to `parseBody()`.
2. It caches the parsed `FormData` on `c.req.bodyCache.formData` using `bufferToFormData` (respecting `HonoRequest`'s header-first read ordering so Bun's lazy multipart boundary is captured before `raw.arrayBuffer()`).
3. It iterates entries into a null-prototype object (`Object.create(null)`):
   - Single-occurrence fields map to `string | File`.
   - Repeated field names (e.g., multiple checkboxes or multi-file `<input type="file" multiple>`) are detected safely with `Object.hasOwn(form, key)` and promoted into an array `(string | File)[]`.
   - Dangerous keys (`__proto__`, `constructor`, `prototype`) never touch `Object.prototype`.
4. If the request body cannot be decoded as valid `FormData` or URL-encoded form data, `validator` throws `new HTTPException(400, { message })` so `app.onError` sees the malformed payload immediately.


---

## Inside `hc`'s Type-System Architecture (`src/client/types.ts`)

Understanding how Hono turns server routes into typed client methods helps when debugging complex TypeScript signatures or contributing to `src/client/`:

- **`Schema` accumulation on `HonoBase`:** Each chained call (`app.get('/users/:id', ...)`) returns a new `Hono<E, S & ToSchema<'get', '/users/:id', Input, Output>, BasePath>` type. Every route path maps to an HTTP-method record containing `input` (merged from all `validator()` middlewares on that route plus extracted `:param` keys) and `output` (inferred from `c.json(...)`, `c.text(...)`, or `TypedResponse<T, Status, Format>`).
- **`PathToChain` & `ClientRequest<S>`:** `src/client/types.ts` recursively splits path strings on `'/'` at the type level (mapping `'/orgs/:orgId/posts'` into `{ orgs: { ':orgId': { posts: { $post: ... } } } }`).
- **`ClientResponse<T, U, F>`:** Extends standard `Response` with discriminated `status` + `.json()` / `.text()` overloads, converting non-JSON-serializable server types (`Date`, `BigInt`-aware fields, `undefined` properties) via `JSONParsed<T>` from `src/utils/types.ts` so the client sees the exact wire representation after `JSON.stringify` / `JSON.parse`.

---

## Common Validator Recipes (`query`, `header`, `cookie`)

Beyond `json` and `form`, `validator()` works uniformly across all six HTTP request targets:

```ts
import { Hono } from 'hono'
import { validator } from 'hono/validator'

const app = new Hono()

// 1. Query string validation with numeric coercion
const listRoute = app.get(
  '/search',
  validator('query', (value, c) => {
    const rawPage = Array.isArray(value.page) ? value.page[0] : value.page
    const page = rawPage ? Number(rawPage) : 1
    if (!Number.isInteger(page) || page < 1) {
      return c.json({ error: 'page must be a positive integer' }, 400)
    }
    return { page, q: typeof value.q === 'string' ? value.q : '' }
  }),
  (c) => {
    const { page, q } = c.req.valid('query')
    return c.json({ page, q })
  }
)

// 2. Request header validation (keys normalized to lowercase)
const webhookRoute = app.post(
  '/webhooks',
  validator('header', (value, c) => {
    const sig = value['x-signature-256']
    if (!sig) return c.text('Missing signature header', 401)
    return { signature: sig }
  }),
  (c) => {
    const { signature } = c.req.valid('header')
    return c.json({ received: signature.length > 0 })
  }
)

// 3. Cookie target validation
const prefsRoute = app.get(
  '/prefs',
  validator('cookie', (value) => ({
    theme: value['theme'] === 'dark' ? ('dark' as const) : ('light' as const),
  })),
  (c) => c.json(c.req.valid('cookie'))
)
```

Notice that every validator target inherits the same null-prototype accumulation and safe key lookup guarantees, so untrusted query keys, headers, or cookies like `__proto__`, `constructor`, or `toString` never collide with `Object.prototype`.
