# Utilities Layer (`src/utils/`) and Core Request Internals

Two closely linked foundational layers sit underneath Hono's routers, middlewares, helpers, JSX runtime, validator, and RPC client: the **leaf stateless utilities** (`src/utils/`) and the **core request/context machinery** (`src/hono-base.ts`, `src/context.ts`, `src/request.ts`). Almost every public subpath in Hono imports from `src/utils/`, so architectural discipline here directly protects tree-shaking, browser compatibility, isolate concurrency, and hot-path throughput across the entire framework.

> **See also:** [Architecture Overview](ARCHITECTURE.md), [Request Lifecycle Guide](guides/request-lifecycle.md), [Security Engineering Guide](security.md), [Runtime Adapters](subsystems/adapters.md), [Helpers Subsystem](subsystems/helpers.md), [Streaming & WebSockets](subsystems/streaming-and-websockets.md), [Caching & Compression](subsystems/caching-and-compression.md), and [Client & Validator](subsystems/client-and-validator.md).

---

## Complete Inventory of `src/utils/`

Every file in `src/utils/` encapsulates a narrow, pure, Web-Standard primitive shared by multiple higher layers:

| Module | Key Exports | Consumers |
|---|---|---|
| `src/utils/url.ts` | `getPath`, `getPathNoStrict`, `getQueryParam`, `getQueryParams`, `mergePath`, `splitRoutingPath`, `tryDecodeURI`, `checkOptionalParameter` | `HonoBase`, all 5 routers, `HonoRequest`, `serve-static` |
| `src/utils/cookie.ts` | `parse`, `parseSigned`, `serialize`, `serializeSigned`, `signedData`, `makeSignature`, `verifySignature` | `src/helper/cookie/`, `src/validator/` |
| `src/utils/html.ts` | `raw`, `HtmlEscapedString`, `HtmlEscapedCallbackPhase`, `escapeToBuffer`, `stringBufferToString`, `resolveCallback` | `src/jsx/**`, `src/helper/html/`, `Context.html` |
| `src/utils/body.ts` | `parseBody` (multipart & urlencoded; flat and `{ dot: true }` nested parsing) | `HonoRequest.parseBody`, `src/validator/` |
| `src/utils/mime.ts` | `getMimeType`, `getExtension`, `mimes`, `BaseMime` | `serve-static`, `ssg`, `Context` header typing, adapters |
| `src/utils/crypto.ts` | `sha256`, `sha384`, `sha512`, `md5` (Web Crypto helpers) | `etag`, `jwt`, `buffer`, `cookie` |
| `src/utils/buffer.ts` | `timingSafeEqual`, `equal`, `bufferToString`, `bufferToFormData` | `basic-auth`, `bearer-auth`, `validator`, `request` |
| `src/utils/encode.ts` | `encodeBase64`, `decodeBase64`, `encodeBase64Url`, `decodeBase64Url` | `jwt`, `jwk`, `basic-auth`, `cookie`, adapters |
| `src/utils/jwt/` | `sign`, `verify`, `decode`, `verifyWithJwks`, `isTokenHeader`, `Jwt*` error subclasses (`types.ts`) | `src/middleware/jwt/`, `src/middleware/jwk/` |
| `src/utils/stream.ts` | `StreamingApi` (`TransformStream` wrapper with `write`, `writeln`, `pipe`, `sleep`, `close`, `onAbort`) | `src/helper/streaming/**` |
| `src/utils/accept.ts` | `parseAccept` (linear quality-value parser for `Accept*` headers) | `src/helper/accepts/`, `src/middleware/language/` |
| `src/utils/headers.ts` | `parseCacheControl`, `RequestHeader`, `ResponseHeader`, header helpers | `Context`, `cache`, `etag`, `cors`, `serve-static` |
| `src/utils/filepath.ts` | `getFilePath`, `getFilePathWithoutDefaultDocument` | `serve-static`, `ssg`, adapters |
| `src/utils/types.ts` | Type-level helpers (`Expect`, `Equal`, `Simplify`, `JSONParsed`, `UnionToIntersection`, etc.) | Core, `client`, `validator`, `jsx` |
| `src/utils/http-status.ts` | Status unions (`ContentfulStatusCode`, `ContentlessStatusCode`, `RedirectStatusCode`) | `Context`, `HTTPException`, `client` |

---

## Leaf Layer Rules for `src/utils/`

### Strictly Zero Upward Domain Imports

`src/utils/` sits at the very bottom of Hono's dependency DAG:

- **Forbidden imports inside `src/utils/**`:** `src/middleware/`, `src/router/`, `src/helper/`, `src/jsx/`, `src/client/`, `src/validator/`, and `adapters/` (formerly `src/adapter/`).
- **Permitted imports:** Sibling files inside `src/utils/**` and narrow root type/exception definitions (`src/types.ts`, `src/http-exception.ts`).

Enforcing this leaf boundary prevents circular ESM initialization bugs, guarantees clean tree-shaking for `hono/tiny` and `hono/utils/*`, and keeps `hono/client` 100% browser-bundleable (since `src/client/` imports from `src/utils/` directly). Whenever two higher layers—two middlewares, a middleware and a helper, or two adapters—need the same stateless utility, promote it downward into `src/utils/`.

### Pure, Stateless, and Web-Standard Only

Every utility under `src/utils/` MUST remain stateless with respect to request lifecycles—no module-level mutable request caches or shared mutable buffers. Because Cloudflare Workers, Deno Deploy, Bun, and Node interleave concurrent requests in a single isolate, mutable module-level request state leaks across requests immediately.

Like the rest of `src/`, `src/utils/` uses strictly Web Standard APIs (`crypto.subtle`, `TextEncoder`/`TextDecoder`, `ReadableStream`/`TransformStream`, `URL`). Structure new utilities like `src/utils/buffer.ts` and `src/utils/mime.ts`, exporting pure functions and narrow types.

---

## Deep Dive Into Key Utility Modules

### Linear-Time URL & Query Scanning (`src/utils/url.ts`)

Calling `new URL(request.url)` on every HTTP request allocates a `URL` object, parses origin/auth/port/hash fields that routing never needs, and runs slower than character scanning. `src/utils/url.ts` extracts pathnames (`getPath`, `getPathNoStrict`) and query parameters (`getQueryParam`, `getQueryParams`) with explicit `indexOf` / `charCodeAt` / `slice` loops:

```ts
// Conceptual fast path in src/utils/url.ts:
// 1. Find the '/' after 'https://' with indexOf('/', url.indexOf(':') + 4)
// 2. Scan forward with charCodeAt(i):
//      - Hit '?' (63) -> slice(start, i) directly (zero decode, zero regex!)
//      - Hit '%' (37) -> fall through to tryDecodeURI slow path only when needed
```

Across `src/utils/url.ts`, `src/utils/cookie.ts`, `src/utils/accept.ts`, and every other string/header parser in `src/utils/`:
- Use linear-time index/character loops (`while`, `indexOf`, `slice`, `charCodeAt`) rather than backtracking regular expressions (never nested quantifiers or trailing `/\/+$/` strips) so execution is guaranteed $O(n)$ even on adversarial inputs.
- Explicitly reject malformed control characters and lone or unclosed quotes (e.g., in `src/utils/cookie.ts` `parse`).

### Prototype-Safe Body & MIME Parsing (`src/utils/body.ts`, `src/utils/mime.ts`)

`parseBody(request, options)` handles both `multipart/form-data` and `application/x-www-form-urlencoded`, supporting `{ all: true }` (preserving multi-value arrays) and `{ dot: true }` (expanding `user.name=Ada` into `{ user: { name: 'Ada' } }`).

Because field names, file extensions, cookie names, and query keys come directly from untrusted HTTP clients, every untrusted-key lookup or accumulator in `src/utils/` MUST:

1. Create result accumulators with `Object.create(null)` so `Object.prototype` properties (`toString`, `valueOf`, `hasOwnProperty`) do not exist on the map.
2. Explicitly skip or reject `__proto__`, `constructor`, and `prototype` keys—including every segment of dotted paths in `parseBody({ dot: true })` (such as `constructor.prototype.polluted`).
3. Guard lookups against plain lookup tables with `Object.hasOwn(map, key)` or strict type checks (`typeof mimeType === 'string'` in `src/utils/mime.ts` `getMimeType`), never truthy `map[key]` or `key in map`.

### Media-Type Normalization and Dynamic `RegExp` Escaping

Any utility inspecting `Content-Type` (such as `parseBody`, `getExtension` in `src/utils/mime.ts`, or `validator()` in `src/validator/validator.ts`) strips parameters and lowercases (`contentType.split(';')[0].trim().toLowerCase()`) so `Multipart/Form-Data; boundary=...` and `Application/X-WWW-Form-Urlencoded; charset=UTF-8` match identically. Any utility constructing `new RegExp(...)` from dynamic strings escapes metacharacters (`str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')`) first. See [Security Engineering Guide](security.md#case-insensitive-http-media-types-and-escaped-dynamic-regexp) and [Runtime Adapters](subsystems/adapters.md) for how this invariant extends across middlewares, validators, and cloud event adapters.

### `StreamingApi` (`src/utils/stream.ts`)

`StreamingApi` wraps a Web Standard `TransformStream` into an ergonomic async writer (`write`, `writeln`, `pipe`, `sleep`, `close`, `onAbort`, `aborted`, `closed`) shared by `stream`, `streamText`, and `streamSSE` in `src/helper/streaming/`. It serializes concurrent writes safely through a promise queue, handles backpressure via `writer.ready`, catches client abort/cancel signals to trigger `onAbort` callbacks, and makes `close()` idempotent so `finally { stream.close() }` never throws if a stream was already aborted.

---

## Core Internals: `HonoBase` and `Context`

### `HonoBase` (`src/hono-base.ts`)

`HonoBase` connects routing, context construction, middleware composition, and error handling (walked through end-to-end in [docs/guides/request-lifecycle.md](guides/request-lifecycle.md)):

- **Route registration:** Methods like `.get()`, `.post()`, `.use()`, `.all()`, `.on()`, `.basePath()`, and `.route()` normalize paths via `mergePath`, record route metadata in `this.routes` (inspected by `hono/dev` and `hono/ssg`), and register handlers into `this.router`.
- **Single-handler fast path:** When `router.match()` returns a single handler with no middlewares, `#dispatch` invokes it directly without allocating `compose` closures—delivering minimal latency for health checks and lean endpoints.
- **Multi-handler path:** Invokes `compose(matched, this.errorHandler, this.notFoundHandler)` and returns `c.res`.

### `Context` State Machine (`src/context.ts`)

`Context` avoids eager heap allocations by initializing internal structures lazily:

- **`#headers` (staged response headers):** Calling `c.header(name, value, options)` before a response is built stages headers in a lightweight map. Calling `c.header(..., { append: true })` preserves multi-valued headers (`Set-Cookie`, `Vary`) rather than overwriting. Once `c.finalized === true`, `c.header(...)` mutates `c.res.headers` directly.
- **`#status` and response builders:** `c.status(code)` records a pending status used by the next `c.text`, `c.json`, `c.html`, `c.body`, or `c.newResponse` call. Passing an explicit status argument (`c.json(data, 201)`) overrides `#status` for that response.
- **`#var` (`c.set` / `c.get` / `c.var`):** Allocated lazily on the first `c.set(...)` call.
- **`#res` and `finalized`:** Accessing `c.res` before any handler produces a response lazily initializes a default `Response` so post-response middlewares never observe `undefined`.

---

## `HonoRequest` and Multi-Read Body Caching (`src/request.ts`)

In the standard Fetch API, `Request.body` is a single-consumption `ReadableStream`: reading `req.text()` in one middleware and `req.json()` in a handler fails with `TypeError: Body already used`. `HonoRequest` (`src/request.ts`) solves this with `c.req.bodyCache` and `#cachedBody`, enabling multiple middlewares, validators, and handlers to read `text()`, `arrayBuffer()`, `blob()`, `formData()`, and `json()` cleanly in any sequence.

### Body Cache State Flow

```text
  c.req.text() / arrayBuffer() / blob() / formData() / json()
        │
        ▼
  ┌──────────────────────────────────────────────────────────────────────┐
  │ 1. Check requested representation slot in `this.bodyCache` FIRST!    │
  │    - e.g. `this.bodyCache.formData` already populated by validator?  │
  │      -> Return immediately! Do NOT touch `raw.arrayBuffer()`         │
  │         (avoids unhandled rejected `Body already used` promise!)     │
  ├──────────────────────────────────────────────────────────────────────┤
  │ 2. Capture `Content-Type` header BEFORE consuming `raw.arrayBuffer()`│
  │    - On Bun, multipart `Request` objects lazily generate their       │
  │      `Content-Type: multipart/form-data; boundary=...` header ONLY   │
  │      before `raw.arrayBuffer()` is consumed!                         │
  ├──────────────────────────────────────────────────────────────────────┤
  │ 3. Cache raw bytes (`bodyCache.arrayBuffer`) and rebuild a synthetic │
  │    `new Response(bytes, { headers: { 'content-type': contentType }})`│
  │    to derive `formData()`, `blob()`, or `text()` consistently.       │
  ├──────────────────────────────────────────────────────────────────────┤
  │ 4. JSON isolation rule: NEVER cache parsed JS objects in `bodyCache`!│
  │    - `c.req.json()` ALWAYS executes `JSON.parse(await this.text())`  │
  │      so every caller receives an independent mutable object.         │
  └──────────────────────────────────────────────────────────────────────┘
```

### Interaction Matrix Across Multiple Body Reads

| Call Sequence | What Happens Inside `HonoRequest` | Why It Matters |
|---|---|---|
| `validator('form')` → `c.req.formData()` | Validator populates `bodyCache.formData`; `c.req.formData()` checks slot first and returns cached `FormData` without calling `raw.arrayBuffer()` | Avoids unhandled `Body already used` rejection |
| `c.req.text()` → `c.req.formData()` | `Content-Type` captured before `raw.arrayBuffer()`; `formData()` derives cleanly from cached bytes + captured header | Prevents Bun `incorrect MIME type/boundary` crash |
| `c.req.json()` (mw) → `c.req.json()` (handler) | Both parse fresh objects from cached `bodyCache.text` (no `bodyCache.json` slot) | Middleware mutating parsed JSON cannot corrupt handler data |
| `c.req.arrayBuffer()` → `c.req.blob()` | `blob()` derives from cached `arrayBuffer` bytes + captured `Content-Type` | Zero duplicate network/stream reads |

Any code in `src/request.ts`, `src/validator/**`, or `src/middleware/**` touching `c.req.bodyCache` MUST preserve all three invariants: check the requested cache slot first, read `Content-Type` before consuming `raw.arrayBuffer()`, and never store or rely on a mutable `bodyCache.json` slot. See [Client & Validator](subsystems/client-and-validator.md#request-validation-srcvalidator) for how `validator('form', ...)` integrates with `bodyCache.formData`.

---

## Performance & Memory Tips

- **Prefer `c.req.path` and `c.req.query()` over `new URL(c.req.url)`** to stay on `src/utils/url.ts`'s zero-allocation scanning fast path.
- **Avoid buffering giant uploads in `bodyCache`:** Calling `c.req.text()` or `c.req.arrayBuffer()` buffers the entire body into RAM. For large uploads or pass-through proxying, stream `c.req.raw.body` directly.
- **Cancel replaced response streams:** Always `await res.body?.cancel()` whenever discarding a `Response` carrying a `ReadableStream`.


---

## Deep Dive: `src/utils/url.ts` Functions and Edge Cases

`src/utils/url.ts` powers path extraction, query string lookup, and route-path normalization across `HonoBase`, all five routers, and `HonoRequest`. Every function avoids backtracking regexes and `new URL()` overhead on the common path:

| Function | Input Example | Output | Edge-Case Notes |
|---|---|---|---|
| `getPath(req)` | `new Request('https://x.io/users/42?a=1')` | `'/users/42'` | Linear charCode scan; decodes `%` only when `charCode === 37` |
| `getPathNoStrict(req)` | `new Request('https://x.io/users/42/')` | `'/users/42'` | Strips single trailing slash (preserves root `'/'`) when `strict: false` |
| `getQueryParam(url, 'id')` | `'https://x.io/?a=1&id=hello%20world'` | `'hello world'` | Scans directly after `?`; avoids allocating a full `URLSearchParams` map for single-key lookups |
| `getQueryParams(url, 'tag')` | `'https://x.io/?tag=a&tag=b'` | `['a', 'b']` | Returns all values for repeated query keys |
| `mergePath('/api/', '/users')` | `'/api/'`, `'/users'` | `'/api/users'` | Collapses boundary slashes cleanly without backtracking regexes |
| `splitRoutingPath('/a/:b{[0-9]+}/c')` | `'/a/:b{[0-9]+}/c'` | `['a', ':b{[0-9]+}', 'c']` | Respects `{...}` regex constraints containing `/` without splitting inside braces |
| `checkOptionalParameter('/api/:a?')` | `'/api/:a?'` | `['/api', '/api/:a']` | Expands trailing optional parameters into concrete router branches |
| `tryDecodeURI(str)` | `'%E3%81%82'` / `'%E0%A4%A'` | `'あ'` / `'%E0%A4%A'` | Safely catches `URIError` on malformed percent-encoding sequences |

---

## Deep Dive: `src/utils/body.ts` (`parseBody`) Parsing Modes

`c.req.parseBody(options)` delegates to `parseBody(request, options)` in `src/utils/body.ts`. It normalizes `Content-Type` via `.split(';')[0].trim().toLowerCase()` and supports both `multipart/form-data` and `application/x-www-form-urlencoded`:

```ts
// 1. Default mode: last value wins for duplicate keys (except `key[]` suffix)
//    Body: "a=1&a=2&tags[]=js&tags[]=ts"
const body1 = await c.req.parseBody()
// => [Object: null prototype] { a: '2', 'tags[]': ['js', 'ts'] }

// 2. `{ all: true }`: preserves every duplicate key as an array automatically
//    Body: "a=1&a=2"
const body2 = await c.req.parseBody({ all: true })
// => [Object: null prototype] { a: ['1', '2'] }

// 3. `{ dot: true }`: expands dotted keys into nested null-prototype objects
//    Body: "user.name=Ada&constructor.prototype.polluted=1&__proto__.x=2"
const body3 = await c.req.parseBody({ dot: true })
// => [Object: null prototype] { user: [Object: null prototype] { name: 'Ada' } }
//    Dangerous segments (`constructor`, `prototype`, `__proto__`) are blocked!
```

Every object level created by `parseBody` uses `Object.create(null)` so inherited properties (`toString`, `valueOf`, `hasOwnProperty`) never collide with user form field names.

---

## Deep Dive: `src/utils/cookie.ts` Wire Format and Parsing

`src/utils/cookie.ts` implements both unsigned RFC 6265 cookies and v5 name-bound signed cookies:

- **Linear parsing (`parse(cookieHeader, name?)`):** Walks semicolon-delimited pairs with `indexOf` / `charCodeAt` loops (no ReDoS regexes), rejects control characters and malformed lone quotes, and decodes percent-encoded values safely.
- **Prefix validation (`serialize(name, value, opt)`):** Enforces `__Secure-` (`secure: true`) and `__Host-` (`secure: true`, `path: '/'`, no `domain`) synchronously before emitting a `Set-Cookie` string.
- **Signed cookie wire format (`serializeSigned` / `parseSigned`):**
  ```text
  <name>=<urlEncodedValue>.<base64Signature>; Path=/; Secure; HttpOnly
  ```
  where `<base64Signature>` is computed via Web Crypto HMAC-SHA256 over `signedData(name, value)` = `[0xFF, ...UTF8(name + '=' + value)]`. Because the cookie name is bound into the MAC and separated from legacy v4 plain-string values by `0xFF`, swapping `a=val.sig` into `b=val.sig` fails `verifySignature` immediately.

---

## Deep Dive: `src/utils/stream.ts` (`StreamingApi`)

`StreamingApi` bridges ergonomic async handler code with Web Streams backpressure and disconnect signals:

```text
  Handler calls stream.write(chunk) / stream.writeln(line) / stream.pipe(readable)
         │
         ├─► Chains onto internal `#writePromise` queue so concurrent writes
         │   never race on `WritableStreamDefaultWriter`
         ├─► Checks `this.aborted` and `this.closed` before pushing chunks
         ├─► Waits on `writer.ready` to respect downstream HTTP backpressure
         ├─► `stream.sleep(ms)` races timer against abort signal so client
         │   disconnect wakes sleeping producers immediately
         └─► `stream.close()` is idempotent and swallows already-closed errors
             so `finally { stream.close() }` is always safe in streaming helpers
```

When building any new streaming primitive in `src/helper/streaming/**`, extend or wrap `StreamingApi` from `src/utils/stream.ts` rather than manipulating `ReadableStreamDefaultController` manually. For full SSE framing, `onAbort` cleanup, and Bun `WeakMap` context-pinning patterns, see [docs/subsystems/streaming-and-websockets.md](subsystems/streaming-and-websockets.md).

### `StreamingApi` Method and State Reference

| Member | Behavior |
|---|---|
| `write(input)` | Accepts `Uint8Array \| string`; encodes strings via shared `TextEncoder`, respects `writer.ready` backpressure, and serializes writes through the internal promise chain |
| `writeln(input)` | Appends `\n` and delegates to `write()` (used by `streamText` and line-delimited protocols) |
| `pipe(body)` | Pipes an upstream `ReadableStream` cleanly into the response stream while keeping abort and close semantics synchronized |
| `sleep(ms)` | Races a timer against the client abort signal so disconnects wake long-polling or heartbeat loops immediately without dangling timers |
| `onAbort(listener)` | Registers cleanup callbacks invoked once when the client closes the connection or cancels the underlying `ReadableStream` |
| `close()` | Idempotently flushes and closes the underlying `WritableStreamDefaultWriter`; safe to invoke unconditionally inside `finally` |
| `aborted` / `closed` | Boolean lifecycle flags checked by producers before pushing additional chunks |

```ts
// Safe producer pattern over StreamingApi (used by stream, streamText, streamSSE):
const producer = async (stream: StreamingApi) => {
  stream.onAbort(() => {
    // Release upstream timers, iterators, or DB cursors immediately on client disconnect
  })
  for (const chunk of chunks) {
    if (stream.aborted) break
    await stream.write(chunk)
  }
}
```


---

## Deep Dive: Cryptography, Buffer, and Encoding Utilities

Four tightly scoped modules in `src/utils/` form Hono's portable cryptographic and binary-encoding foundation—all built strictly over Web Crypto (`crypto.subtle`) and typed arrays with zero Node builtins:

### `src/utils/crypto.ts`
- Wraps `crypto.subtle.digest` for `sha256`, `sha384`, `sha512`, and provides `md5` for legacy compatibility where non-cryptographic checksums are requested.
- Converts `string` and `ArrayBuffer` / `Uint8Array` inputs cleanly via `TextEncoder`, returning lowercase hex strings or raw `ArrayBuffer`s without allocating unnecessary intermediate buffers.

### `src/utils/buffer.ts`
- **`timingSafeEqual(a, b, hashFunction?)`:** Normalizes arbitrary-length string or buffer inputs by hashing both with SHA-256 via Web Crypto and performing a constant-time bitwise XOR sweep across every byte. Always `async`; used by `basic-auth`, `bearer-auth`, and any secret-comparing middleware (see [Auth & Security Middleware](subsystems/auth-and-security-middleware.md)).
- **`equal(a, b)`:** Fast byte-for-byte equality for non-secret `ArrayBuffer` comparisons.
- **`bufferToString(buffer)` / `bufferToFormData(arrayBuffer, contentType)`:** Converts cached `ArrayBuffer` bytes back into UTF-8 strings or reconstructed `FormData` instances (wrapping bytes inside a synthetic `Response` carrying the captured `Content-Type` header so multipart boundaries decode identically across runtimes).
- **`sha256` / digest interop:** Accepts `ArrayBuffer` and typed-array views cleanly without copying when slices align to the backing buffer.

### `src/utils/encode.ts`
- **`encodeBase64` / `decodeBase64`:** Standard RFC 4648 base64 encoding/decoding used by Basic Auth and cloud event adapters (`isBase64Encoded` binary bodies in [docs/subsystems/adapters.md](subsystems/adapters.md)). Works purely on `Uint8Array` / `ArrayBuffer` and Web APIs with zero Node `Buffer` dependency, processing byte chunks safely without hitting `Function.prototype.apply` / spread argument stack limits on large binary payloads.
- **`encodeBase64Url` / `decodeBase64Url`:** Canonical **unpadded** RFC 4648 §5 base64url encoding/decoding used across `src/utils/jwt/**`. Rejects non-canonical `=` padding and non-zero trailing bits so JWT signatures cannot be mutated into alternate equivalent encodings that bypass replay caches.
- **UTF-8 & binary boundaries:** When adapters decode text responses from raw bytes instead of base64, they must pass `{ ignoreBOM: true }` to `new TextDecoder('utf-8', { ignoreBOM: true })` so leading `\uFEFF` BOM bytes survive intact (see [Runtime Adapters](subsystems/adapters.md#3-preserving-binary-payloads-and-leading-utf-8-boms)).

### Buffer and Encoding Reference Summary

| Function | Module | Input / Output | Key Invariant |
|---|---|---|---|
| `timingSafeEqual(a, b)` | `src/utils/buffer.ts` | `string \| ArrayBuffer` → `Promise<boolean>` | Web Crypto SHA-256 + constant-time XOR sweep; never short-circuits |
| `equal(a, b)` | `src/utils/buffer.ts` | `ArrayBuffer, ArrayBuffer` → `boolean` | Byte-for-byte equality for non-secret buffers |
| `bufferToFormData(buf, ct)` | `src/utils/buffer.ts` | `ArrayBuffer, string` → `Promise<FormData>` | Preserves captured `Content-Type` boundary across runtimes (critical on Bun) |
| `encodeBase64` / `decodeBase64` | `src/utils/encode.ts` | `ArrayBufferLike` ↔ `string` | Web-Standard RFC 4648 base64; zero `node:buffer` dependency |
| `encodeBase64Url` / `decodeBase64Url` | `src/utils/encode.ts` | `ArrayBufferLike` ↔ `string` | Canonical unpadded RFC 4648 §5; rejects padding & malleable trailing bits |

### `src/utils/jwt/`
- **`jwt.ts` (`sign`, `verify`, `decode`, `isTokenHeader`):** Enforces explicit caller-supplied `alg`, rejects `alg: none` and `crit` headers in `isTokenHeader`, validates `exp`, `nbf`, and `iat` numeric timestamps, and verifies signatures through `jws.ts` (`signing`, `verifying`).
- **`jwk.ts` (`verifyWithJwks`):** Imports remote or static JWK keys via `crypto.subtle.importKey` and verifies against explicit allowed algorithms.
- **`types.ts`:** Defines the typed `Jwt*` error hierarchy (`JwtAlgorithmNotImplemented`, `JwtTokenInvalid`, `JwtTokenNotBefore`, `JwtTokenExpired`, `JwtTokenIssuedAt`, `JwtHeaderInvalid`, `JwtTokenSignatureMismatched`) so callers and middlewares never have to string-match generic `Error` messages.

---

## Deep Dive: `src/utils/mime.ts` (Curated MIME Lookup & Extension Resolution)

`serveStatic`, `Context` `Content-Type` header typing (`BaseMime`), SSG (`hono/ssg`), and static adapters all need fast, zero-dependency mapping between file extensions and HTTP `Content-Type` values. Pulling in a full IANA `mime-db` dataset would bloat edge bundles like `hono/serve-static` and `hono/ssg` by tens of kilobytes for hundreds of obscure extensions rarely served on the web.

### Single Curated Table (`_baseMimes` / `mimes`) and Charset Policy

`src/utils/mime.ts` maintains a single curated `const _baseMimes` table (exported as `mimes` and driving the `BaseMime` TypeScript union type) so compile-time `Content-Type` autocomplete and runtime MIME resolution stay in lockstep with zero runtime dependencies:

- **Textual & script/markup entries MUST include `; charset=utf-8`:** Plain text, HTML (`htm`, `html`), CSS (`css`), JavaScript (`js`, `mjs`), XML (`xml`), XHTML (`xhtml`), and SVG (`svg`) entries explicitly append `; charset=utf-8` so browsers never fall back to legacy locale encodings and cause mojibake.
- **Binary formats and `application/json` MUST omit `charset`:** Images (`png`, `jpg`, `webp`, `avif`, `ico`), fonts (`woff`, `woff2`, `ttf`), media (`mp4`, `webm`, `mp3`), archives/documents (`pdf`, `zip`, `wasm`), and `application/json` (RFC 8259 defaults JSON to UTF-8 and strict clients reject charset parameters) MUST omit any `charset` parameter.
- **Widening `_baseMimes` expands `BaseMime`:** Whenever a contributor adds a new default extension to `_baseMimes`, it automatically expands the `BaseMime` union type—preserve exact parameter formatting (`; charset=utf-8` on textual types, no charset on binary or `application/json`).

| Asset Category | Example Extensions | Charset Policy in `_baseMimes` | Example Value |
|---|---|---|---|
| HTML / XHTML / XML | `htm`, `html`, `xhtml`, `xml` | **Includes `; charset=utf-8`** | `text/html; charset=utf-8` |
| Stylesheets & Scripts | `css`, `js`, `mjs` | **Includes `; charset=utf-8`** | `text/javascript; charset=utf-8` |
| Plain Text & Vector Markup | `txt`, `csv`, `svg` | **Includes `; charset=utf-8`** | `image/svg+xml; charset=utf-8` |
| JSON Data | `json` | **Omits `charset`** | `application/json` |
| Raster Images & Icons | `png`, `jpg`, `jpeg`, `gif`, `webp`, `avif`, `ico` | **Omits `charset`** | `image/webp` |
| Fonts, Media, Archives, WASM | `woff2`, `mp4`, `webm`, `pdf`, `zip`, `gz`, `wasm` | **Omits `charset`** | `application/wasm` |

### `getMimeType(filename, mimes?)` and `getExtension(mimeType)`

| Function | Exact Semantics & Edge-Case Handling |
|---|---|
| `getMimeType(filename, customMimes?)` | Matches **only** the trailing alphanumeric extension via `/\.([a-zA-Z0-9]+?)$/`, lowercases the captured extension, looks it up in the caller-supplied override map (or default `mimes`), and returns the entry **only if `typeof mimeType === 'string'`**—otherwise `undefined`. Passing a custom map lets `serveStatic({ mimes })` support niche formats without inflating Hono's core bundle, while the strict `typeof === 'string'` check prevents inherited `Object.prototype` properties (`file.toString`, `file.constructor`) from ever returning a truthy function. |
| `getExtension(mimeType)` | Strips parameters from `;` onward (`mimeType.split(';')[0]`) and lowercases the essence before reverse-searching `mimes`, returning the matching extension or `undefined`. Inputs like `'text/html; charset=UTF-8'`, `'Text/HTML'`, and `'text/html'` all resolve cleanly. |

### Representative Lookup Examples

| Call | Result | Why |
|---|---|---|
| `getMimeType('bundle.MJS')` | `'text/javascript; charset=utf-8'` | Trailing extension lowercased; JS includes UTF-8 charset |
| `getMimeType('icon.svg')` | `'image/svg+xml; charset=utf-8'` | SVG is XML-based text and requires UTF-8 charset |
| `getMimeType('api/data.json')` | `'application/json'` | JSON omits `charset` per RFC 8259 |
| `getMimeType('photo.PNG')` | `'image/png'` | Binary format omits `charset` |
| `getMimeType('archive.tar.gz')` | `'application/gzip'` | Matches trailing alphanumeric extension `.gz` |
| `getMimeType('notes.toString')` | `undefined` | Non-string `Object.prototype` property rejected |
| `getMimeType('model.glb', { glb: 'model/gltf-binary' })` | `'model/gltf-binary'` | Optional override map supports niche asset formats |
| `getExtension('Text/HTML; charset=UTF-8')` | `'htm'` / `'html'` | Parameters from `;` onward stripped and essence lowercased |

Always import `getMimeType`, `getExtension`, `mimes`, and `BaseMime` from `src/utils/mime.ts` rather than maintaining duplicate extension maps in middlewares, helpers, or adapters. See [Caching & Compression](subsystems/caching-and-compression.md) for how `serveStatic` pairs `getMimeType` with `ETag` and `Content-Type` headers, and [Runtime Adapters](subsystems/adapters.md) for media-type classification at cloud event boundaries.

---

## Deep Dive: `src/utils/filepath.ts` (Portable Asset Path Normalization & Traversal Rejection)

Static-file middlewares (`src/middleware/serve-static/`), SSG (`src/helper/ssg/`), and runtime adapters (`adapters/cloudflare-workers`, `adapters/cloudflare-pages`, `adapters/bun`, `adapters/deno`) all map untrusted URL pathnames into normalized relative asset keys for filesystem lookups, KV manifests, and static buckets across POSIX and Windows-style inputs.

### Pure, OS-Independent Normalization (Zero `node:path`, Zero `new URL()`)

`src/utils/filepath.ts` intentionally avoids both `node:path` (which breaks Web Standards portability across Cloudflare Workers, Fastly Compute, and browsers) and `new URL()` (which percent-encodes characters inconsistently for static asset and KV manifest keys). Instead, it provides two pure string-normalization functions:

1. **`getFilePath({ filename, root?, defaultDocument? })`:**
   - Appends `defaultDocument` (defaulting to `'index.html'`) whenever `filename` ends with `/` or lacks a file extension (`!/\.[a-zA-Z0-9_-]+$/`).
   - Delegates normalization and security checks to `getFilePathWithoutDefaultDocument()`.
2. **`getFilePathWithoutDefaultDocument({ filename, root? })`:**
   - **Rejects `..` traversal segments:** Tests `/(?:^|[\/\\])\.\.(?:$|[\/\\])/` and returns `undefined` immediately on any parent-directory segment—whether delimited by `/` or Windows `\`.
   - **Strips leading relative/root prefixes and normalizes separators:** Removes a leading `./` or `/` from `filename` and replaces all `\` separators with `/` so Windows-style backslash tricks (`..\secret` or `dir\file.txt`) normalize consistently on POSIX stores.
   - **Joins with `root` cleanly:** Trims trailing `/` from `root`, joins `root` and `filename`, and trims leading `./` or `/` from the joined result when `root` is relative.
   - **Blocks relative-root escape (`//` payloads):** Returns `undefined` whenever `root` is relative (`root[0] !== '/'`) yet the normalized result starts with `/` (`path[0] === '/'`). This closes double-slash payloads (such as `//etc/passwd` when `root` is `''` or `'./public'`) that would otherwise survive a single leading-slash strip and escape `root`.

### Normalization & Rejection Matrix

| `filename` | `root` | `getFilePath(...)` | `getFilePathWithoutDefaultDocument(...)` | Notes |
|---|---|---|---|---|
| `'/docs'` | `'./public'` | `'public/docs/index.html'` | `'public/docs'` | Extensionless path appends `defaultDocument` |
| `'/assets/app.js'` | `'./public/'` | `'public/assets/app.js'` | `'public/assets/app.js'` | Trailing `/` on `root` trimmed |
| `'sub\\page.html'` | `'static'` | `'static/sub/page.html'` | `'static/sub/page.html'` | Backslashes normalized to `/` |
| `'/a/../secret.txt'` | `'public'` | `undefined` | `undefined` | `..` segment rejected |
| `'..\\secret.txt'` | `'public'` | `undefined` | `undefined` | Windows backslash `..` rejected |
| `'//etc/passwd'` | `''` | `undefined` | `undefined` | Relative-root escape (`path[0] === '/'`) rejected |
| `'/etc/hosts'` | `'/var/www'` | `'/var/www/etc/hosts/index.html'` | `'/var/www/etc/hosts'` | Explicit absolute `root` remains rooted under `/var/www` |

**Caller contract:** Every caller of `getFilePath` and `getFilePathWithoutDefaultDocument` MUST check for `undefined` before performing any filesystem I/O, bucket read, or KV manifest lookup—treating `undefined` as not-found rather than falling back to the raw request path. Reuse `src/utils/filepath.ts` everywhere URL paths map to static asset keys (see also [Security Engineering Guide](security.md#static-asset-path-traversal-and-root-escape-defenses-srcutilsfilepathts) and [Edge Adapters](subsystems/edge-adapters.md)).

### Composing `filepath.ts` and `mime.ts` in Static Asset Serving

Static middlewares (`src/middleware/serve-static/`) and runtime adapters compose `src/utils/filepath.ts` and `src/utils/mime.ts` in a strict three-step pipeline:

```text
  Incoming URL path (e.g., `/docs/guide` or `/assets/app.MJS`)
        │
        ├─► 1. Normalize & guard traversal via `getFilePath({ filename, root, defaultDocument })`
        │       - Returns `undefined` on `..`, backslash traversal, or relative-root `//` escape
        │       - Caller immediately yields `await next()` / 404 (zero I/O performed!)
        │
        ├─► 2. Read static bytes/stream from platform store (Bun.file, Deno.open, KV/Assets)
        │
        └─► 3. Resolve `Content-Type` via `getMimeType(assetPath, customMimes)`
                - Trailing alphanumeric extension lowercased (`/\.([a-zA-Z0-9]+?)$/`)
                - Text/HTML/CSS/JS/XML/XHTML/SVG get `; charset=utf-8` automatically
                - Binary formats & `application/json` omit `charset`
```

```ts
// Canonical static-asset resolution pattern (zero node:path, zero mime-db):
const assetPath = getFilePath({ filename: c.req.path, root: './public' })
if (!assetPath) {
  return await next() // fail closed on invalid/traversal paths
}
const content = await readAsset(assetPath)
if (!content) {
  return await next()
}
const mimeType = getMimeType(assetPath, options.mimes)
if (mimeType) {
  c.header('Content-Type', mimeType)
}
return c.body(content)
```

---

## Deep Dive: `accept.ts`, `headers.ts`, and `Content-Type` Helpers

### `src/utils/accept.ts` (`parseAccept`)
Parses HTTP content-negotiation headers (`Accept`, `Accept-Language`, `Accept-Encoding`) such as `text/html, application/xhtml+xml, application/xml;q=0.9, */*;q=0.8` into `{ type, params, q }[]` sorted by quality factor `q` (and specificity). Uses linear splitting/scanning without backtracking regexes so long or malformed `Accept*` headers execute in guaranteed $O(n)$ time. Used by `src/helper/accepts/` and `src/middleware/language/`.

### `src/utils/headers.ts` (`parseCacheControl`, Header Unions, & `Content-Type` Hygiene)
Provides lightweight, RFC 9111–aware header parsing helpers and strongly typed HTTP header name unions (`RequestHeader`, `ResponseHeader`) used across `Context`, `cache`, `etag`, `cors`, and `serve-static`:

- **`parseCacheControl(header)`:** Parses comma-delimited `Cache-Control` headers (e.g., `'public, max-age=60, stale-while-revalidate=300'`) into a structured directive map, normalizing directive names case-insensitively and handling optional quoted values without backtracking regexes.
- **Typed header autocomplete (`RequestHeader`, `ResponseHeader`):** Drives IDE autocomplete on `c.req.header(...)` and `c.header(...)` while still permitting custom extension header names without breaking strict TypeScript inference.
- **Immutability & zero mutation:** Helpers never mutate caller-owned `Headers` or directive records in place; callers composing response headers (`Vary`, `Cache-Control`, `Set-Cookie`) preserve pre-existing tokens via `append: true` or structured merges.
- **Consistent `Content-Type` essence extraction across layers:** Every module classifying `Content-Type` follows the same RFC 9110 essence normalization (`contentType.split(';')[0].trim().toLowerCase()`):

```ts
// Shared Content-Type essence normalization idiom across Hono:
const raw = c.req.header('content-type')
const essence = raw ? raw.split(';')[0].trim().toLowerCase() : ''
// 'Application/Problem+JSON; charset=UTF-8' -> 'application/problem+json'
// 'Multipart/Form-Data; boundary=----WebKit' -> 'multipart/form-data'
```

| Subsystem | Module | Why Essence Normalization Matters |
|---|---|---|
| Body parser | `src/utils/body.ts` | Recognizes `Multipart/Form-Data; boundary=...` and `Application/X-WWW-Form-Urlencoded; charset=UTF-8` |
| MIME reverse lookup | `src/utils/mime.ts` (`getExtension`) | Strips `; charset=UTF-8` and lowercases before searching `mimes` |
| Request validator | `src/validator/validator.ts` (`getMediaType`) | Matches `application/json`, `+json` vendor types, and form payloads identically to `parseBody` |
| Method override | `src/middleware/method-override/index.ts` | Detects form-encoded method override fields regardless of header casing or charset parameters |
| Cloud event adapters | `adapters/aws-lambda`, `adapters/lambda-edge` | Classifies `Text/CSV; charset=UTF-8` as UTF-8 text (`ignoreBOM: true`) vs. binary base64 |

See [Caching & Compression](subsystems/caching-and-compression.md) for how `headers.ts` interacts with `ETag`, `Cache-Control`, and `Vary`, and [Runtime Adapters](subsystems/adapters.md) for event-boundary serialization.

---

## Utility Design Checklist for Contributors

Before adding or modifying a file under `src/utils/`:

- [ ] **Zero upward imports:** Imports only sibling `src/utils/**` files or narrow root types (`src/types.ts`, `src/http-exception.ts`).
- [ ] **Zero request-scoped module state:** Pure functions and immutable lookup tables only (safe under multi-tenant edge isolate concurrency).
- [ ] **Web Standards only:** Zero `node:*` imports (no `node:path`, `node:crypto`, `node:buffer`).
- [ ] **Adversarial input safety:** Null-prototype accumulators, linear-time scans without ReDoS, case-insensitive media-type essence extraction, and escaped dynamic `RegExp` inputs.
- [ ] **Fail-closed contracts:** Security-sensitive utilities like `getFilePath` / `getMimeType` / `parseSigned` return `undefined` or `false` cleanly on invalid inputs so callers never accidentally fall back to unsafe defaults.


---

## `src/utils/html.ts` Internals (`HtmlEscapedString` & `StringBuffer`)

`src/utils/html.ts` is the shared escaping and buffering kernel used by both `src/jsx/**` and `src/helper/html/` (`html` tagged templates). Keeping it in `src/utils/` lets `Context.html()` and templates interoperate with JSX without importing the JSX runtime (see [JSX Subsystem](subsystems/jsx.md)).

### Core Data Types and Functions

```ts
export type HtmlEscaped = {
  isEscaped: true
  callbacks?: HtmlEscapedCallback[]
}
export type HtmlEscapedString = string & HtmlEscaped
export type StringBuffer = (string | Promise<string>)[]
export type StringBufferWithCallbacks = StringBuffer & {
  callbacks?: HtmlEscapedCallback[]
}
```

- **`raw(value, callbacks?)`:** Returns a `new String(value)` boxed with `isEscaped = true` (and optional post-render callbacks), marking trusted HTML so `escapeToBuffer` writes it verbatim.
- **`escapeToBuffer(str, buffer)`:** Scans `str` linearly with `charCodeAt` for `&` (38), `<` (60), `>` (62), `"` (34), and `'` (39). When none of those five characters appear—the common case for most text nodes—it pushes `str` directly into `buffer` with **zero regex matching and zero intermediate string allocations**.
- **`stringBufferToString(buffer, callbacks)`:** Fast-paths synchronous buffers with `buffer.join('')` + `resolveCallback` in `HtmlEscapedCallbackPhase.Stringify`; when any slot is a `Promise<string>`, awaits all promises and flushes callbacks in phase order (`Stringify` → `BeforeStream` → `Stream`).

---

## `src/utils/http-status.ts` and `src/utils/types.ts`

- **`src/utils/http-status.ts`** separates HTTP status codes into narrow TypeScript unions (`InfoStatusCode`, `SuccessStatusCode`, `RedirectStatusCode`, `ClientErrorStatusCode`, `ServerErrorStatusCode`, `ContentlessStatusCode` for `101 | 204 | 205 | 304`, and `ContentfulStatusCode`). `HTTPException` accepts `ContentfulStatusCode`, while `c.body(null, 204)` and `c.redirect(url, 302)` enforce valid status codes at compile time.
- **`src/utils/types.ts`** provides reusable compile-time utilities (`JSONValue`, `JSONObject`, `JSONParsed`, `Simplify`, `UnionToIntersection`, `Expect`, `Equal`, `HasRequiredKeys`, `IsAny`) used across `HonoBase`, `validator`, and `hc`—all zero-runtime type definitions that erase completely in emitted JavaScript.
