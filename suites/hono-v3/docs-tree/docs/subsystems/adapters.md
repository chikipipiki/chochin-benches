# Runtime Adapters (`adapters/`)

Hono's core application (`app.fetch(request, env, executionCtx)`) speaks pure Web Standards (`Request` and `Response`). Real-world hosting platforms, however, vary widely in how they invoke user code, serialize cloud events, read static assets, upgrade WebSockets, or expose client IP metadata. Standalone runtime adapter packages under `adapters/` bridge each platform's native runtime boundary to `app.fetch` without leaking platform APIs into core `src/`.

> **See also:** [Edge & Native Fetch Adapters](edge-adapters.md) for Cloudflare Workers/Pages, Deno, Bun, Vercel, Netlify, Fastly Compute, and Service Workers; [Writing Adapters](../guides/writing-adapters.md) for step-by-step adapter authoring; [Utilities & Internals](../utils-and-internals.md) for `Content-Type` media-type stripping/lowercasing, `src/utils/mime.ts` MIME lookup, `src/utils/filepath.ts` path normalization, and `src/utils/encode.ts` base64 encoding; [Security Engineering Guide](../security.md) for header sanitization, media-type/regex hygiene, and traversal defenses; [Build & Packaging](../build-and-packaging.md); and [Testing Guide](../testing.md).

---

## v5 Standalone Adapter Architecture

In Hono v4, adapters lived inside the core package under `src/adapter/`. In Hono v5 (`#5499`), all runtime adapters were extracted into standalone `@hono/*` workspace packages under `adapters/<platform>/`:

| Adapter Package Path | Target Platform | Invocation Model | Key Exports |
|---|---|---|---|
| `adapters/aws-lambda` | AWS Lambda (API Gateway v1/v2, ALB, Function URLs) | JSON event / Lambda Response Streaming | `handle`, `streamHandle` |
| `adapters/lambda-edge` | AWS CloudFront Lambda@Edge | CloudFront viewer/origin event | `handle` |
| `adapters/cloudflare-workers` | Cloudflare Workers | Native Fetch (`export default app`) | `serveStatic`, `upgradeWebSocket`, `getConnInfo` |
| `adapters/cloudflare-pages` | Cloudflare Pages Functions | Pages `EventContext` | `handle`, `serveStatic` |
| `adapters/bun` | Bun (`Bun.serve`) | Native Fetch (`export default app`) | `serveStatic`, `upgradeWebSocket`, `getConnInfo`, `toSSG` |
| `adapters/deno` | Deno (`Deno.serve`) | Native Fetch (`Deno.serve(app.fetch)`) | `serveStatic`, `upgradeWebSocket`, `getConnInfo`, `toSSG` |
| `adapters/vercel` | Vercel Edge & Serverless Functions | Fetch / Vercel handler | `handle`, `getConnInfo` |
| `adapters/netlify` | Netlify Functions & Edge Functions | Fetch / Netlify Context | `handle` |
| `adapters/service-worker` | Browser Service Workers | `FetchEvent` listener | `fire`, `handle` |
| `adapters/ant` | Ant runtime | Platform handler bridge | Platform helpers |

*(Node.js HTTP/1.1 and HTTP/2 hosting lives in the separate `@hono/node-server` repository, while Fastly Compute invokes `app.fetch` directly.)*

---

## Strict Isolation and Confining Platform APIs to the Boundary

The biggest hazard in a multi-runtime monorepo is cross-adapter dependency bleed: if `@hono/cloudflare-workers` accidentally imports a helper from `@hono/aws-lambda` that pulls in `node:stream/promises`, Cloudflare Workers deployments break at bundle time.

Every adapter package under `adapters/<platform>/` enforces four strict architectural boundaries:

1. **Zero cross-adapter imports:**
   `adapters/<platform>/` MUST NOT import from any sibling `adapters/<other>/` package. Never create a shared `adapters/shared-node.ts` helper across serverless adapters—doing so couples Node-backed adapters with edge-only adapters.
2. **Promote shared platform-agnostic logic into core:**
   Whenever multiple adapters need the same platform-agnostic logic (base64 encoding, static-file path resolution via `src/utils/filepath.ts`, MIME lookup via `src/utils/mime.ts`, SSG traversal), place it in core `src/utils/`, `src/helper/`, or `src/middleware/` (such as `src/middleware/serve-static/` and `src/helper/ssg/`) and keep each adapter as a thin wrapper (see `adapters/bun/src/serve-static.ts`, [Utilities & Internals](../utils-and-internals.md), and [Writing Adapters](../guides/writing-adapters.md)).
3. **Confine `node:*` imports and platform globals strictly to the adapter boundary:**
   Platform-specific `node:*` modules (`node:stream`, `node:fs`) and ambient globals (`Deno`, `Bun`, `caches`, `WebSocketPair`) are permitted ONLY inside that platform's adapter package. The adapter MUST translate native events, headers, and streams into standard Web `Request` / `Response` objects at the outer boundary before invoking `app.fetch(request, env, executionCtx)` so every route handler and middleware remains 100% portable.
4. **Declare ambient runtime APIs locally inside the adapter package:**
   Adapters that reference ambient runtime globals (such as `Deno` APIs inside `adapters/deno`) MUST declare every newly referenced runtime API in the adapter's local ambient type declaration file (for example, `adapters/deno/src/deno.d.ts`) rather than assuming host global types are installed globally. Every adapter package must pass standalone type-checking cleanly:
   ```sh
   ./node_modules/.bin/tsc -p adapters/<platform>/tsconfig.json --noEmit
   ```

---

## Event-Driven Adapter Translation (AWS Lambda & Lambda@Edge)

Native Fetch runtimes (Cloudflare Workers, Deno, Bun) pass a standard `Request` straight to `app.fetch`. Event-driven cloud gateways—AWS API Gateway v1 (REST), API Gateway v2 (HTTP API), Application Load Balancer (ALB), and CloudFront Lambda@Edge—deliver platform-specific JSON event objects and expect structured JSON response payloads back.

```text
  Cloud Gateway Event (API Gateway v1 / v2 / ALB / CloudFront Lambda@Edge)
        │
        ├─► 1. Detect event format (v1 REST, v2 HTTP, ALB, or CloudFront)
        ├─► 2. Extract method, path, query string, and raw incoming headers
        ├─► 3. Sanitize non-ASCII header values (`[^\x00-\x7F]`) BEFORE `new Headers()`
        ├─► 4. Decode incoming body (`base64` -> `Uint8Array` if `isBase64Encoded: true`)
        ├─► 5. Build Web `Request` and call `await app.fetch(req, { event, lambdaContext })`
        │
        ▼
  Web `Response` returned by Hono
        │
        ├─► 6. Extract status code and response headers
        ├─► 7. Extract multiple `Set-Cookie` headers separately via `res.headers.getSetCookie()`
        │       (NEVER comma-join or collapse with `Object.fromEntries(res.headers)`)
        ├─► 8. Normalize `Content-Type` case-insensitively (`split(';')[0].trim().toLowerCase()`)
        │       and inspect `Content-Encoding` to classify binary vs. UTF-8 text body
        ├─► 9. Serialize body bytes faithfully:
        │       - Binary / compressed -> base64 (`isBase64Encoded: true`)
        │       - UTF-8 text -> `new TextDecoder('utf-8', { ignoreBOM: true })`
        │         (preserves leading `\uFEFF` UTF-8 BOM bytes!)
        └─► Return cloud event response (or pipe into AWS `awslambda.HttpResponseStream`)
```

---

## Header Sanitization and Multi-Valued `Set-Cookie`

Three subtle boundary bugs recur whenever cloud events are translated to and from Web Standard `Request` / `Response` objects. Adapters under `adapters/**` (modeled on `sanitizeHeaderValue` and `handle` in `adapters/aws-lambda/src/handler.ts` and `adapters/lambda-edge/src/handler.ts`) guard against all three explicitly:

### 1. Sanitizing Non-ASCII Incoming Headers

Load balancers and cloud gateways occasionally forward raw incoming headers containing characters above `0x7F` (for example, unencoded UTF-8 or Latin-1 bytes in `Referer`, `User-Agent`, or custom headers). Under the Fetch specification, `new Headers()` and `headers.append(name, value)` throw a synchronous `TypeError` on any character outside `0x00–0x7F`, crashing the request with an unhandled `500` before `app.fetch` or `app.onError` even executes.

Adapters converting platform events into Web `Request` objects MUST sanitize non-ASCII header values (`[^\x00-\x7F]`) before passing them into `Headers` (see also [Security Engineering Guide](../security.md)):

```ts
// Exemplar pattern from adapters/aws-lambda/src/handler.ts:
const sanitizeHeaderValue = (value: string): string =>
  value.replace(/[^\x00-\x7F]/g, '')
```

### 2. Preserving Multiple `Set-Cookie` Headers Separately

Most HTTP headers can be joined with `, ` safely. **`Set-Cookie` cannot**, because cookie attributes themselves contain commas (`Expires=Wed, 21 Oct 2026 07:28:00 GMT`). Using `Object.fromEntries(res.headers)` or comma-joining `Set-Cookie` headers silently drops or corrupts cookies across browsers.

Runtime adapters MUST always extract `Set-Cookie` separately via `res.headers.getSetCookie()` (or multi-value structures) and map them into the platform's dedicated multi-cookie representation:

| Platform / Event Format | How Multi-Valued `Set-Cookie` Is Serialized |
|---|---|
| API Gateway v2 (HTTP API) | Top-level `cookies: string[]` field alongside `headers` |
| API Gateway v1 (REST) / ALB | `multiValueHeaders['set-cookie']: string[]` |
| CloudFront Lambda@Edge | `headers['set-cookie']: [{ key: 'set-cookie', value: '...' }, ...]` |

### 3. Preserving Binary Payloads and Leading UTF-8 BOMs

Web responses include both binary assets (PNGs, PDFs, protobufs, gzipped/brotli payloads) and UTF-8 text responses that intentionally start with a Byte Order Mark (`\uFEFF`, bytes `EF BB BF`, commonly required for Excel-compatible UTF-8 CSV downloads).

By default in JavaScript, `new TextDecoder('utf-8')` sets `{ ignoreBOM: false }`, which **silently strips** any leading UTF-8 BOM! Decoding a Lambda response body with default `TextDecoder` quietly drops `\uFEFF` from every BOM-prefixed CSV or text file.

Adapters serializing Web `Response` bodies MUST:

1. **Preserve leading UTF-8 BOMs:** Decode UTF-8 text bodies using `new TextDecoder('utf-8', { ignoreBOM: true })`.
2. **Preserve binary payloads byte-for-byte:** Encode binary and compressed (`Content-Encoding`) bodies to base64 with `isBase64Encoded: true` (or CloudFront's `bodyEncoding: 'base64'`), never passing binary bytes through UTF-8 text decoding.
3. **Classify `Content-Type` case-insensitively without parameters:** Normalize `Content-Type` via `contentType.split(';')[0].trim().toLowerCase()` when determining text vs. binary encoding so mixed-case headers with charset parameters (`Text/CSV; charset=UTF-8`, `Application/JSON; charset=utf-8`) are handled consistently. See [Utilities & Internals](../utils-and-internals.md#deep-dive-srcutilsmimets-curated-mime-lookup--extension-resolution) for curated MIME/charset conventions (`getMimeType`, `getExtension`) and [Security Engineering Guide](../security.md#case-insensitive-http-media-types-and-escaped-dynamic-regexp) for framework-wide media-type and regex hygiene.

---

## Platform-Specific Guides

### AWS Lambda (`adapters/aws-lambda`)
- **`handle(app)`:** Buffers response into API Gateway v1/v2 or ALB response objects; supports `isBase64Encoded` binary payloads and `getSetCookie()`.
- **`streamHandle(app)`:** Uses AWS Lambda Response Streaming (`awslambda.HttpResponseStream`) for streaming responses (`stream`, `streamSSE`, streaming JSX) with lower time-to-first-byte and payloads larger than the 6 MB buffered limit.
- **Event access:** The original Lambda `event` and `lambdaContext` are exposed on `c.env` so handlers can inspect Cognito claims, request IDs, or SQS/ALB metadata when needed.

### CloudFront Lambda@Edge (`adapters/lambda-edge`)
- Translates CloudFront's `{ [lowerName]: [{ key, value }] }` header structure in both directions, respects CloudFront read-only header restrictions, sanitizes non-ASCII headers, preserves multi-valued `Set-Cookie` arrays, and preserves binary/BOM bodies.

### Cloudflare Workers & Pages (`adapters/cloudflare-workers`, `adapters/cloudflare-pages`)
- Workers invoke `export default app` natively; `@hono/cloudflare-workers` provides thin wrappers for `serveStatic` (over Workers Assets or KV `__STATIC_CONTENT`, delegating path normalization to `src/utils/filepath.ts` and MIME lookup to `src/utils/mime.ts`), `upgradeWebSocket` (over `WebSocketPair`), and `getConnInfo` (`CF-Connecting-IP`).
- Pages Functions wrap `handle(app)` to adapt `EventContext` (`context.request`, `context.env`, `context.waitUntil`) into `app.fetch`.
- See [Edge & Native Fetch Adapters](edge-adapters.md) for deployment recipes, KV/Assets static serving, and platform-specific nuances across Cloudflare, Deno, Bun, Vercel, Netlify, Fastly Compute, and Service Workers.

### Bun & Deno (`adapters/bun`, `adapters/deno`)
- Both runtimes natively execute `app.fetch`. Their adapters provide thin wrappers around core `src/middleware/serve-static/` (`Bun.file`, `Deno.open`), `src/helper/websocket/` (`defineWebSocketHelper`), `src/helper/conninfo/`, and `src/helper/ssg/` (`toSSG` with runtime filesystem modules).
- Keep `adapters/deno/src/deno.d.ts` updated whenever `adapters/deno` calls a new `Deno.*` API so standalone `tsc -p adapters/deno/tsconfig.json --noEmit` stays green.

### Vercel, Netlify, Service Worker, and Ant
- **`adapters/vercel` & `adapters/netlify`:** Export `handle(app)` bridging serverless/edge function signatures and `getConnInfo`.
- **`adapters/service-worker`:** Exports `fire(app)` and `handle(app)` wiring `self.addEventListener('fetch', ...)` to `event.respondWith(app.fetch(event.request))`.
- **`adapters/ant`:** Isolated runtime bridge following the same zero-cross-adapter boundary rules.

---

## Testing and Troubleshooting Adapters

Whenever modifying an adapter package under `adapters/<platform>/`:

1. Run unit tests:
   ```sh
   ./node_modules/.bin/vitest run --config vitest.local.mjs adapters/<platform>/
   ```
2. Run standalone TypeScript type-checking:
   ```sh
   ./node_modules/.bin/tsc -p adapters/<platform>/tsconfig.json --noEmit
   ```
3. Verify edge-case tests for event-driven adapters:
   - Non-ASCII incoming headers (`> 0x7F`) sanitized without throwing in `Headers`
   - Multiple `Set-Cookie` response headers (with `Expires=Wed, 21 Oct ...` commas) kept distinct
   - Binary base64 payloads (images, gzipped streams, `application/octet-stream`)
   - UTF-8 text responses with a leading BOM (`\uFEFF`) preserved byte-for-byte
   - Mixed-case `Content-Type` headers with parameters


---

## AWS Event Format Mapping Reference

`adapters/aws-lambda` and `adapters/lambda-edge` normalize five distinct AWS event schemas into standard Web `Request` and `Response` objects:

| Field | API Gateway v1 (REST) | API Gateway v2 (HTTP API) | Application Load Balancer (ALB) | Lambda@Edge (CloudFront) |
|---|---|---|---|---|
| **HTTP Method** | `event.httpMethod` | `event.requestContext.http.method` | `event.httpMethod` | `request.method` |
| **Path** | `event.path` | `event.rawPath` | `event.path` | `request.uri` |
| **Query String** | `event.queryStringParameters` / `multiValueQueryStringParameters` | `event.rawQueryString` | `event.queryStringParameters` / `multiValueQueryStringParameters` | `request.querystring` |
| **Incoming Headers** | `event.headers` / `event.multiValueHeaders` | `event.headers` + `event.cookies` | `event.headers` / `event.multiValueHeaders` | `request.headers[lower]: [{ key, value }]` |
| **Outgoing `Set-Cookie`** | `multiValueHeaders['set-cookie']` | `cookies: string[]` (from `res.headers.getSetCookie()`) | `multiValueHeaders['set-cookie']` | `headers['set-cookie']: [{ key, value }]` |
| **Binary Flag** | `isBase64Encoded: true` | `isBase64Encoded: true` | `isBase64Encoded: true` | `bodyEncoding: 'base64'` |

---

## Concrete Translation Walkthroughs

### 1. Incoming Non-ASCII Header Sanitization

Incoming ALB / API Gateway event containing a raw non-ASCII header value:

```json
{
  "version": "2.0",
  "rawPath": "/search",
  "headers": {
    "x-client-note": "café-東京",
    "user-agent": "CustomClient/1.0"
  },
  "requestContext": { "http": { "method": "GET" } }
}
```

Without `sanitizeHeaderValue`, `headers.append('x-client-note', 'café-東京')` throws a synchronous `TypeError` before Hono even routes the request. With `sanitizeHeaderValue` stripping `[^\x00-\x7F]`, `Headers` constructs cleanly with `x-client-note: caf-` and `app.fetch` proceeds normally.

### 2. Multi-Valued `Set-Cookie` Serialization

Suppose a login handler calls `setCookie` twice:
- `Set-Cookie: __Host-sid=abc; Path=/; Secure; HttpOnly; Expires=Wed, 21 Oct 2026 07:28:00 GMT`
- `Set-Cookie: theme=dark; Path=/; Max-Age=86400`

Calling `Object.fromEntries(res.headers)` or comma-joining collapses both headers into a single ambiguous comma-delimited string that breaks browser parsing of `Expires=Wed, 21 Oct ...`. Instead, the adapter calls `res.headers.getSetCookie()` and emits:

```json
{
  "statusCode": 200,
  "headers": {
    "content-type": "application/json"
  },
  "cookies": [
    "__Host-sid=abc; Path=/; Secure; HttpOnly; Expires=Wed, 21 Oct 2026 07:28:00 GMT",
    "theme=dark; Path=/; Max-Age=86400"
  ],
  "body": "{\"ok\":true}",
  "isBase64Encoded": false
}
```

### 3. UTF-8 BOM Text vs. Binary Response Encoding

- **UTF-8 CSV with BOM (`Content-Type: Text/CSV; charset=utf-8`, bytes `EF BB BF 69 64 2C 6E 61 6D 65`):**
  1. Adapter normalizes `Content-Type` via `contentType.split(';')[0].trim().toLowerCase()` → `'text/csv'` (classified as text).
  2. Adapter decodes body bytes using `new TextDecoder('utf-8', { ignoreBOM: true })` → `"\uFEFFid,name"`.
  3. Leading `\uFEFF` survives untouched (whereas default `new TextDecoder('utf-8')` would have silently stripped it).
- **Gzipped JSON (`Content-Type: application/json`, `Content-Encoding: gzip`):**
  1. Adapter sees binary `Content-Encoding` (or binary MIME type such as `image/png` / `application/octet-stream`).
  2. Encodes raw `ArrayBuffer` bytes via `encodeBase64` from `hono/utils/encode` and sets `isBase64Encoded: true`.

---

## Standard Adapter Package Anatomy

Every standalone package under `adapters/<platform>/` follows the same minimal layout:

```text
adapters/<platform>/
├── package.json         # Standalone @hono/<platform> manifest (peerDependency on hono)
├── tsconfig.json        # Checked independently via `tsc -p adapters/<platform>/tsconfig.json --noEmit`
└── src/
    ├── index.ts         # Public entry point re-exporting handle / serveStatic / upgradeWebSocket / etc.
    ├── handler.ts       # Platform event <-> Web Request/Response boundary translation
    ├── handler.test.ts  # Unit tests (non-ASCII headers, Set-Cookie, binary, UTF-8 BOM)
    └── <runtime>.d.ts   # Local ambient declarations for runtime globals (e.g., adapters/deno/src/deno.d.ts)
```

Before opening a PR that modifies or adds an adapter, verify:
1. Zero imports from any sibling `adapters/<other>/` package.
2. Platform-specific `node:*` imports and runtime globals stay strictly inside that adapter package.
3. Newly used ambient runtime APIs are declared in the adapter's local `.d.ts` file.
4. Both `./node_modules/.bin/vitest run --config vitest.local.mjs adapters/<platform>/` and `./node_modules/.bin/tsc -p adapters/<platform>/tsconfig.json --noEmit` pass cleanly.


---

## AWS Lambda Response Streaming (`streamHandle`)

Standard AWS Lambda (`handle(app)`) buffers the entire HTTP response into a JSON object limited to 6 MB. When serving Server-Sent Events (`streamSSE`), LLM token streams (`streamText`), streaming JSX (`renderToReadableStream`), or large downloads on AWS Lambda Function URLs, `@hono/aws-lambda` exports `streamHandle(app)`:

```ts
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { streamHandle } from '@hono/aws-lambda'

const app = new Hono()

app.get('/stream', (c) =>
  streamSSE(c, async (stream) => {
    for (let i = 0; i < 5; i++) {
      await stream.writeSSE({ data: `chunk-${i}`, id: String(i) })
      await stream.sleep(200)
    }
  })
)

export const handler = streamHandle(app)
```

Under the hood, `streamHandle` wraps `awslambda.streamifyResponse`, converts the Lambda Function URL event into a Web `Request` (applying the exact same non-ASCII header sanitization), invokes `app.fetch`, extracts `statusCode`, `headers`, and `cookies: res.headers.getSetCookie()` into `awslambda.HttpResponseStream.from(responseStream, metadata)`, and pipes `res.body` chunks directly into the AWS Node writable stream via `node:stream`—all strictly confined inside `adapters/aws-lambda/`.

---

## Static File Serving and WebSocket Upgrades Across Native Fetch Runtimes

Native Fetch adapters (`adapters/cloudflare-workers`, `adapters/cloudflare-pages`, `adapters/bun`, `adapters/deno`) keep their implementations minimal by delegating core protocol logic back into `src/middleware/serve-static/` and `src/helper/websocket/`:

| Capability | `adapters/bun` | `adapters/deno` | `adapters/cloudflare-workers` |
|---|---|---|---|
| **Static files (`serveStatic`)** | Wraps core `serveStatic` with `Bun.file(path)` stream reader | Wraps core `serveStatic` with `Deno.open(path)` + `Deno.stat(path)` | Wraps core `serveStatic` with Workers Assets / KV `__STATIC_CONTENT` manifest lookup |
| **WebSockets (`upgradeWebSocket`)** | Uses `defineWebSocketHelper` + exports `websocket` handler passed to `Bun.serve({ fetch: app.fetch, websocket })` | Uses `defineWebSocketHelper` + `Deno.upgradeWebSocket(c.req.raw)` | Uses `defineWebSocketHelper` + `new WebSocketPair()` returning `new Response(null, { status: 101, webSocket: client })` |
| **Connection info (`getConnInfo`)** | Reads `server.requestIP(c.req.raw)` via `c.env` | Reads `Deno.ServeHandlerInfo.remoteAddr` via `c.env` | Reads `CF-Connecting-IP` request header |
| **SSG (`toSSG`)** | Supplies `Bun` filesystem module to core `hono/ssg` | Supplies `Deno` filesystem module to core `hono/ssg` | N/A (build-time runs on Node/Bun/Deno) |

### Example: Wiring `Bun.serve` With `upgradeWebSocket` and `serveStatic`

```ts
import { Hono } from 'hono'
import { serveStatic, upgradeWebSocket, websocket } from '@hono/bun'

const app = new Hono()

app.use('/static/*', serveStatic({ root: './public' }))

app.get(
  '/ws',
  upgradeWebSocket(() => ({
    onMessage(event, ws) {
      ws.send(`echo: ${event.data}`)
    },
  }))
)

export default {
  port: 3000,
  fetch: app.fetch,
  websocket,
}
```

### Example: Keeping `adapters/deno/src/deno.d.ts` Clean

Because `adapters/deno` is type-checked in Node/Vitest environments where global `Deno` types are not installed, `adapters/deno/src/deno.d.ts` declares the narrow subset of `Deno.*` APIs actually called by the adapter (`Deno.open`, `Deno.stat`, `Deno.upgradeWebSocket`, `Deno.writeFile`, `Deno.mkdir`, `Deno.ServeHandlerInfo`, etc.). Whenever a PR calls a new `Deno` API inside `adapters/deno/src/`, add its minimal structural signature to `adapters/deno/src/deno.d.ts` and verify with:

```sh
./node_modules/.bin/tsc -p adapters/deno/tsconfig.json --noEmit
```


---

## Adapter Compatibility Notes and Common Pitfalls

- **API Gateway v1 binary media types:** Even when `@hono/aws-lambda` returns `isBase64Encoded: true`, API Gateway v1 (REST API) requires configuring `binaryMediaTypes` (such as `*/*` or `image/*`) in AWS API Gateway settings; otherwise AWS delivers the base64 text string verbatim instead of decoding bytes for clients. API Gateway v2 (HTTP API) and Lambda Function URLs decode `isBase64Encoded: true` automatically.
- **CloudFront Lambda@Edge read-only headers:** Lambda@Edge rejects responses attempting to mutate CloudFront-restricted headers (such as `content-length`, `transfer-encoding`, `via`, `host` depending on the trigger type). Keep header mutation rules tested in `adapters/lambda-edge/src/handler.test.ts`.
- **Cloudflare Workers `executionCtx.waitUntil`:** When wrapping `app.fetch` manually inside a Cloudflare Worker's `fetch(request, env, ctx)` export, always forward all three arguments (`return app.fetch(request, env, ctx)`) so handlers accessing `c.executionCtx.waitUntil(...)` do not throw.
- **Deno & Bun `serveStatic` root paths:** `serveStatic({ root: './public' })` resolves relative to the runtime's current working directory; use explicit path prefixes and rely on core `src/utils/filepath.ts` (`getFilePath` / `getFilePathWithoutDefaultDocument`) for directory-traversal and relative-root escape neutralization (`..`, `\`, `//etc/passwd`) and `src/utils/mime.ts` (`getMimeType`) for `Content-Type` resolution rather than reimplementing path sanitization or extension tables inside an adapter (see [Utilities & Internals](../utils-and-internals.md) and [Writing Adapters](../guides/writing-adapters.md)).
- **Preserving `c.env` types:** Each adapter exports its own bindings type (for example, `LambdaEvent` / `LambdaContext` in `@hono/aws-lambda`) so applications can type `new Hono<{ Bindings: Bindings }>()` cleanly without casting `c.env as any`.
