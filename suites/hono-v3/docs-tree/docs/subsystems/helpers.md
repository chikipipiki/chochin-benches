# Helpers Subsystem (`src/helper/`)

Whereas middlewares in `src/middleware/` wrap the request/response onion automatically across matched paths, helpers in `src/helper/` are explicit functions and utilities that route handlers and application modules call directly for cookies, HTTP streaming, Server-Sent Events (SSE), reverse proxying, runtime environment detection, static site generation (SSG), WebSockets, HTML templates, content negotiation, and typed factories. Every helper lives at `src/helper/<name>/index.ts` with a leading `@module` JSDoc block and ships as an independent ESM subpath export (`hono/<name>`).

> **See also:** [Streaming & WebSockets](streaming-and-websockets.md) for deep dives on `hono/streaming`, `hono/websocket`, and `hono/css`; [Security Engineering Guide](../security.md) for cookie signing and proxy defenses; [Utilities & Internals](../utils-and-internals.md) for `src/utils/cookie.ts`, `src/utils/stream.ts`, `src/utils/mime.ts`, `src/utils/filepath.ts`, and `src/utils/accept.ts`; [Runtime Adapters](adapters.md) and [Edge Adapters](edge-adapters.md); and [JSX Subsystem](jsx.md).

---

## Helper Catalog and Architectural Placement

Helpers sit at Layer 2 alongside middlewares: they consume core types (`Context`, `HonoBase`, `HTTPException`) and delegate low-level stateless algorithms (cookie serialization/HMAC, stream wrappers, HTML escaping, `Accept*` parsing, base64 encoding) downward to `src/utils/`.

| Subpath | Source Directory | Core Exports | Responsibility |
|---|---|---|---|
| `hono/adapter` | `src/helper/adapter/` | `env`, `getRuntimeKey` | Centralized runtime detection and environment variable access |
| `hono/cookie` | `src/helper/cookie/` | `getCookie`, `setCookie`, `deleteCookie`, `getSignedCookie`, `setSignedCookie`, `generateCookie`, `generateSignedCookie` | RFC 6265bis cookie handling and name-bound HMAC-SHA256 signed cookies |
| `hono/streaming` | `src/helper/streaming/` | `stream`, `streamText`, `streamSSE`, `SSEStreamingApi` | Binary, text, and Server-Sent Events HTTP streaming |
| `hono/proxy` | `src/helper/proxy/` | `proxy` | Lightweight Web-Standard HTTP reverse proxying |
| `hono/websocket` | `src/helper/websocket/` | `defineWebSocketHelper`, `WSContext`, `WSEvents` | Runtime-agnostic WebSocket upgrade abstraction |
| `hono/ssg` | `src/helper/ssg/` | `toSSG`, `ssgParams`, `disableSSG`, `onlySSG`, `defaultExtensionMap` | Static site generation by driving `app.request()` over static routes |
| `hono/html` | `src/helper/html/` | `html`, `raw` | Escaped HTML tagged template literals |
| `hono/factory` | `src/helper/factory/` | `createFactory`, `createMiddleware`, `createHandlers` | Reusable typed handler/middleware factories |
| `hono/testing` | `src/helper/testing/` | `testClient` | Typed `hc` client bound directly to `app.request()` |
| `hono/accepts` | `src/helper/accepts/` | `accepts` | Content negotiation over `Accept`, `Accept-Language`, `Accept-Encoding` |
| `hono/conninfo` | `src/helper/conninfo/` | `ConnInfo`, `GetConnInfo` | Shared client remote address interface implemented by adapters |
| `hono/css` | `src/helper/css/` | `css`, `cx`, `keyframes`, `Style` | Zero-runtime CSS-in-JS integrated with JSX `StringBuffer` callbacks |
| `hono/dev` | `src/helper/dev/` | `showRoutes`, `inspectRoutes`, `getRouterName` | Route-table and active-router diagnostics |
| `hono/route` | `src/helper/route/` | `baseRoutePath`, `matchedRoutes`, `routePath` | Runtime inspection of matched route patterns |

### DOM-Free Public Helper Types

Hono applications frequently run in Node.js, Deno, and Cloudflare Workers with a `tsconfig.json` that omits `"dom"` from `compilerOptions.lib`. Public helper types under `src/helper/**`—especially `src/helper/websocket/**` (`defineWebSocketHelper`, `WSContext`, `WSEvents`, `WSMessageReceive`)—MUST remain completely free of DOM-only global type dependencies (`WebSocketEventMap`, `Window`, `MessageEvent` from `lib.dom.d.ts`). Define minimal structural interfaces locally so server and edge projects type-check cleanly without importing browser DOM globals.

---

## Runtime Detection and Environment Access (`src/helper/adapter/`)

JavaScript runtimes expose environment variables in incompatible ways:

- **Cloudflare Workers / Fastly Compute:** Per-request bindings object passed into `app.fetch(req, env)` and exposed on `c.env`.
- **Node.js / Bun:** `process.env` (and `Bun.env`).
- **Deno:** `Deno.env.toObject()`.

Scattering ad-hoc `typeof Deno !== 'undefined'`, `process.versions`, or `globalThis.process.env` checks across helpers and middlewares causes inconsistent detection as runtimes evolve and silently breaks on Cloudflare Workers where bindings live exclusively on `c.env`.

### Centralized `getRuntimeKey()` and `env(c)`

All code outside standalone runtime adapters (`adapters/**`, formerly `src/adapter/**`) MUST detect runtimes and read environment variables exclusively through `getRuntimeKey()` and `env(c)` from `src/helper/adapter/index.ts`:

```ts
import { env, getRuntimeKey } from '../adapter' // inside src/helper/**
// or from '../../helper/adapter' inside src/middleware/**

export const readConfig = (c: Context) => {
  const runtime = getRuntimeKey()
  // 'workerd' | 'deno' | 'bun' | 'node' | 'fastly' | 'edge-light' | 'other' | ...
  const { API_KEY, LOG_LEVEL } = env<{ API_KEY: string; LOG_LEVEL?: string }>(c)
  return { runtime, API_KEY, LOG_LEVEL }
}
```

Internally, `getRuntimeKey()` checks the standardized `navigator.userAgent` first (`Cloudflare-Workers`, `Deno`, `Bun`, `Node.js`, etc.) and falls back cleanly in one single place. Whenever Hono adds a new JavaScript runtime target, it is added once to the `Runtime` union and `getRuntimeKey` in `src/helper/adapter/index.ts`, and every helper and middleware inherits the update automatically.

---

## Cookie Helpers and Prefix Enforcement (`src/helper/cookie/`)

`hono/cookie` wraps the stateless parser and serializer in `src/utils/cookie.ts` to provide `getCookie`, `setCookie`, `deleteCookie`, `getSignedCookie`, `setSignedCookie`, `generateCookie`, and `generateSignedCookie`.

### Cookie Attributes Reference

| Option | Effect on `Set-Cookie` | Notes |
|---|---|---|
| `path` | `Path=/...` | Must be `'/'` for `__Host-` cookies |
| `domain` | `Domain=...` | Must be omitted for `__Host-` cookies |
| `secure` | `Secure` | Mandatory (`true`) for `__Secure-` and `__Host-` cookies |
| `httpOnly` | `HttpOnly` | Prevents `document.cookie` access in browsers |
| `sameSite` | `SameSite=Strict \| Lax \| None` | `None` requires `secure: true` in modern browsers |
| `maxAge` | `Max-Age=<seconds>` | Relative expiration in seconds |
| `expires` | `Expires=<HTTP-date>` | Absolute UTC expiration timestamp |
| `partitioned` | `Partitioned` | CHIPS partitioned cookie attribute (requires `secure: true`) |
| `priority` | `Priority=Low \| Medium \| High` | Browser eviction hint |
| `prefix` | `'secure' \| 'host'` | Prepends `__Secure-` or `__Host-` and enforces attributes |

When deleting a cookie via `deleteCookie(c, name, options)`, pass the same `path`, `domain`, and `secure`/`prefix` attributes used when setting it; otherwise browsers treat the deletion as targeting a different cookie scope and retain the original cookie.

### Enforcing RFC 6265bis Cookie Prefixes and Syntax

Browsers enforce strict security rules on cookies prefixed with `__Secure-` or `__Host-`. If server code omits `Secure` on a `__Secure-` cookie or sets a `Domain` on a `__Host-` cookie, browsers silently drop the cookie—producing subtle dev/prod security gaps.

`src/helper/cookie/index.ts` and `src/utils/cookie.ts` catch misconfiguration immediately at call time:

- **`__Secure-` prefix:** MUST have `secure: true`.
- **`__Host-` prefix:** MUST have `secure: true`, `path: '/'`, and **no** `domain`.
- **Name and value hygiene:** Cookie names and values are validated against illegal control characters and lone/unclosed quotes to prevent header injection and parser differentials across browsers.

### Signed Cookies and Domain-Separated MACs

`setSignedCookie` and `getSignedCookie` authenticate cookie values with HMAC-SHA256 over Web Crypto (`crypto.subtle`) so applications can detect tampering without a server-side session store.

#### Why Cookie Name Binding and `0xFF` Domain Separation Are Mandatory

If a signed cookie computes its HMAC solely over the value (`HMAC(secret, value)`), an attacker who holds a valid signed cookie `a=value.sig` can replay that exact `value.sig` under another cookie name `b=value.sig` signed with the same secret (cross-cookie signature swapping). Meanwhile, signing plain UTF-8 `${name}=${value}` risks colliding with legacy Hono v4 signatures over plain string values that happen to contain `=`.

Therefore, `src/utils/cookie.ts` (and all callers under `src/helper/cookie/**`) MUST compute HMAC-SHA256 input via `signedData(name, value)`:

```text
  HMAC-SHA256 input = [ 0xFF, ...UTF8(name + '=' + value) ]
```

- **Name binding:** Every signature is cryptographically bound to both `name` and `value`.
- **Unambiguous separator:** Because valid RFC 6265 cookie names cannot contain `=`, `name + '=' + value` splits unambiguously.
- **UTF-8 domain separation:** Byte `0xFF` cannot appear in valid UTF-8 (RFC 3629), guaranteeing complete domain separation from any legacy v4 plain-string signature.

Every cookie signing and verification path (`signedData`, `makeSignature`, `verifySignature`, `serializeSigned`, `parseSigned` in `src/utils/cookie.ts`) MUST pass both cookie `name` and `value`. See [Security Engineering Guide](../security.md#cookie-security-and-name-bound-signed-cookies) and [Utilities & Internals](../utils-and-internals.md#deep-dive-srcutilscookiets-wire-format-and-parsing).

---

## Proxy Helper (`src/helper/proxy/`)

`proxy(input, init?)` (`src/helper/proxy/index.ts`) forwards incoming HTTP requests to an upstream origin using standard `fetch`—ideal for BFF gateways, API aggregation, and edge path rewriting.

```ts
import { proxy } from 'hono/proxy'

app.all('/api/v2/*', (c) => {
  return proxy(`https://backend.internal${c.req.path}`, {
    ...c.req,
    headers: {
      ...c.req.header(),
      'X-Forwarded-Host': c.req.header('host'),
    },
  })
})
```

### Hop-by-Hop Header Stripping and `Host` Hygiene

Forwarding incoming headers verbatim to an upstream origin breaks HTTP/1.1 framing, introduces request-smuggling vectors, and causes TLS/SNI virtual-host mismatches on CDNs and reverse proxies.

`src/helper/proxy/**` enforces two strict RFC 9110 rules:

1. **Strip hop-by-hop headers:** Remove all hop-by-hop headers on proxied requests and responses:
   - `connection` (and any header names nominated in `Connection`)
   - `keep-alive`
   - `proxy-authenticate`
   - `proxy-authorization`
   - `te`
   - `trailer`
   - `transfer-encoding`
   - `upgrade`
2. **Never forward the incoming `host` header verbatim to a different upstream target:** Leaving the client's `Host: public.example.com` intact when proxying to `https://backend.internal` causes SNI/Host validation errors or upstream routing confusion. Unless explicitly targeting the same origin with caller intent, strip incoming `host` so `fetch` populates it from the target URL.

---

## Streaming and SSE Helpers (`src/helper/streaming/`)

Hono's streaming subsystem supports raw binary streaming (`stream`), chunked UTF-8 text streaming (`streamText`), and Server-Sent Events (`streamSSE`). All three layer over the stateless `StreamingApi` wrapper in `src/utils/stream.ts`. For extended streaming patterns, backpressure tuning, WebSocket lifecycle recipes, and `hono/css`, see [Streaming & WebSockets](streaming-and-websockets.md).

### Architecture and Execution Lifecycle

```text
  app.get('/events', (c) =>
    streamSSE(c, async (stream) => { ... }, async (err, stream) => { ... })
  )
        │
        ├─► 1. Create TransformStream -> SSEStreamingApi(writable, readable)
        ├─► 2. Set response headers:
        │       Content-Type: text/event-stream
        │       Cache-Control: no-cache
        │       Connection: keep-alive
        ├─► 3. Stash Context in WeakMap<ReadableStream, Context> (`contextStash`)
        │       (keeps Context alive on Bun without leaking closed streams!)
        ├─► 4. Launch background `run(stream, cb, onError)`:
        │         try {
        │           await cb(stream)
        │         } catch (e) {
        │           if (onError) {
        │             await onError(e, stream)  // handles BOTH sync & async onError
        │           }
        │         } finally {
        │           stream.close()              // ALWAYS emits EOF!
        │         }
        └─► 5. Immediately return `c.newResponse(stream.responseReadable)`
```

### Mandatory Invariants for All Streaming Helpers

Every streaming helper under `src/helper/streaming/**` (including `stream`, `streamText`, `streamSSE`, and any future line-delimited or NDJSON helper) MUST follow five rules modeled on `src/helper/streaming/sse.ts`:

1. **Extend or wrap `StreamingApi` from `src/utils/stream.ts`:** Reuses consistent backpressure, `.write()`, `.writeln()`, `.pipe()`, `.sleep()`, `.close()`, and `.onAbort()` handling across all streaming helpers.
2. **Reject CR/LF (`[\r\n]`) in single-line frame metadata before writing:**
   In SSE (`writeSSE({ data, event, id, retry })`) and similar line-framed protocols, single-line metadata fields (`event`, `id`, `retry`, frame headers) are delimited by newlines. Allowing `\r` or `\n` inside `event` or `id` lets untrusted input inject forged `data:` or `event:` frames (frame smuggling). Validate single-line metadata fields and **throw `Error` before writing** whenever `[\r\n]` is detected. (By contrast, multi-line `data` in SSE is split on line breaks and prefixed with `data: ` per line per the WHATWG EventSource spec.)
3. **Support both synchronous and asynchronous `onError` callbacks:**
   Accept `(e: Error, stream) => void | Promise<void>` and invoke `await onError(e, stream)` inside `try/catch` so simple synchronous loggers and async cleanup writers both behave cleanly without unhandled rejections.
4. **Always call `stream.close()` inside a `finally` block:**
   Whether the stream callback succeeds, throws synchronously, rejects asynchronously, or `onError` itself throws, `finally { stream.close() }` ensures the client receives EOF rather than hanging on an open connection forever.
5. **Hold `Context` references in a `WeakMap<ReadableStream, Context>`:**
   Runtimes such as Bun can collect or tear down `Context` mid-stream once the handler returns the `Response`. Storing `(stream.responseReadable -> c)` in a `WeakMap` (`contextStash` in `src/helper/streaming/sse.ts`) pins `Context` for the lifetime of the stream without retaining memory after the stream closes—never use a strong `Map`.

### Practical SSE Example (With Abort Handling and Heartbeats)

```ts
import { streamSSE } from 'hono/streaming'

app.get('/sse', (c) => {
  return streamSSE(
    c,
    async (stream) => {
      let id = 0
      stream.onAbort(() => {
        // Release upstream subscriptions / DB listeners when client disconnects
      })
      while (!stream.aborted) {
        await stream.writeSSE({
          event: 'tick',
          id: String(id++),
          data: JSON.stringify({ now: Date.now() }),
        })
        await stream.sleep(1000)
      }
    },
    (err) => {
      console.error('SSE stream error:', err)
    }
  )
})
```

---

## WebSockets (`src/helper/websocket/`), SSG (`src/helper/ssg/`), and Dev Helpers

### WebSocket Helper (`defineWebSocketHelper`)

WebSocket upgrade APIs vary completely across runtimes (`WebSocketPair` on Cloudflare Workers, `Deno.upgradeWebSocket` on Deno, `Bun.serve` `websocket` on Bun). `src/helper/websocket/index.ts` provides `defineWebSocketHelper` and `WSContext` so each standalone adapter under `adapters/<platform>/` supplies only its minimal upgrade callback while application handlers share one uniform `{ onOpen, onMessage, onClose, onError }` contract—all typed without DOM-only globals (`WebSocketEventMap`, `Window`). See [Streaming & WebSockets](streaming-and-websockets.md), [Runtime Adapters](adapters.md), and [Edge Adapters](edge-adapters.md).

### Static Site Generation (`toSSG`)

`src/helper/ssg/` turns a Hono app into static HTML/JSON/asset files by traversing `app.routes`, invoking `app.request(path)` in-process, filtering routes via `disableSSG()` / `onlySSG()` / `ssgParams()`, and writing files through an injected `fsModule` (supplied by `adapters/bun`, `adapters/deno`, or `@hono/node-server` so `src/helper/ssg/` never imports `node:fs`). Static output path normalization and extension resolution reuse `src/utils/filepath.ts` and `src/utils/mime.ts` (see [Utilities & Internals](../utils-and-internals.md)). Lifecycle hooks (`beforeRequestHook`, `afterResponseHook`, `afterGenerateHook`) allow custom filtering, sitemap generation, and post-processing.

### Content Negotiation (`accepts`) and Diagnostics (`dev`)

- **`accepts(c, options)`** (`src/helper/accepts/`) negotiates `Accept`, `Accept-Language`, or `Accept-Encoding` using linear-time quality-value parsing in `src/utils/accept.ts`. Remember to append `Vary` (`append: true`) when serving negotiated representations!
- **`showRoutes(app)` / `inspectRoutes(app)` / `getRouterName(app)`** (`src/helper/dev/`) print route tables, middleware names, and the winning `SmartRouter` engine—essential tools when debugging routing or middleware order.


---

## Deep Dive: Static Site Generation (`src/helper/ssg/`)

`hono/ssg` turns any Hono application (JSX SSR pages, Markdown blogs, JSON API snapshots) into a directory of static files by invoking `app.request()` directly against registered routes—no headless browser or running HTTP server required.

### End-to-End SSG Workflow

```ts
import { Hono } from 'hono'
import { ssgParams, disableSSG, onlySSG, toSSG } from 'hono/ssg'
import fs from 'node:fs/promises' // supplied by runtime adapter (e.g. @hono/bun or @hono/deno)

const app = new Hono()

// Expand dynamic route `/posts/:slug` into concrete static pages
app.get(
  '/posts/:slug',
  ssgParams(async () => [{ slug: 'intro' }, { slug: 'v5-release' }]),
  (c) => c.html(`<h1>Post: ${c.req.param('slug')}</h1>`)
)

// Exclude dynamic API endpoints from static export
app.get('/api/live', disableSSG(), (c) => c.json({ now: Date.now() }))

// Restrict routes so they only execute during SSG builds
app.get('/sitemap.xml', onlySSG(), (c) =>
  c.text('<urlset></urlset>', 200, { 'Content-Type': 'application/xml' })
)

// Run SSG with runtime-provided fsModule (keeps src/helper/ssg/ Web-Standard!)
const result = await toSSG(app, fs, {
  dir: './dist-static',
  beforeRequestHook: (req) => req,
  afterResponseHook: (res) => res,
  afterGenerateHook: (res) => {
    console.log(`Generated ${res.files.length} static files`)
  },
})
```

Key design details of `src/helper/ssg/`:
- **Injected `fsModule`:** `toSSG` never imports `node:fs` directly; callers (or thin wrappers in `adapters/bun/src/ssg.ts` and `adapters/deno/src/ssg.ts`) supply the `FileSystemModule` (`writeFile`, `mkdir`). This preserves Hono's Web Standards boundary inside `src/`.
- **Extension mapping (`defaultExtensionMap`):** Automatically maps response `Content-Type` (`text/html` → `.html`, `application/json` → `.json`, `text/plain` → `.txt`, etc.) to output file paths, normalizing media types case-insensitively without parameters.

---

## Deep Dive: Typed Factories (`src/helper/factory/`)

When splitting route handlers and custom middlewares into separate controller files, writing `(c: Context<AppEnv, '/users/:id'>) => ...` manually on every handler is verbose and fragile. `createFactory<AppEnv>()` solves this ergonomically:

```ts
import { createFactory } from 'hono/factory'

type AppEnv = {
  Bindings: { DB: D1Database }
  Variables: { userId: string }
}

const factory = createFactory<AppEnv>()

export const requireUser = factory.createMiddleware(async (c, next) => {
  const userId = c.req.header('x-user-id')
  if (!userId) {
    return c.text('Unauthorized', 401)
  }
  c.set('userId', userId)
  await next()
})

export const getUserHandlers = factory.createHandlers(requireUser, (c) => {
  // Both c.env.DB and c.var.userId are inferred automatically!
  return c.json({ userId: c.var.userId })
})
```

Using `factory.createApp()` also lets you attach initialization hooks (`initApp`) that run once when creating modular sub-apps.

---

## Deep Dive: Content Negotiation (`accepts`) and Connection Info (`conninfo`)

### Content Negotiation (`src/helper/accepts/`)

`accepts(c, options)` parses `Accept`, `Accept-Language`, or `Accept-Encoding` quality values (`q=0.9`, wildcards `*/*`) using the linear-time parser in `src/utils/accept.ts`:

```ts
import { accepts } from 'hono/accepts'

app.get('/items', (c) => {
  const format = accepts(c, {
    header: 'Accept',
    supports: ['application/json', 'text/html'],
    default: 'application/json',
  })
  c.header('Vary', 'Accept', { append: true })
  return format === 'text/html' ? c.html('<ul>...</ul>') : c.json({ items: [] })
})
```

Always remember to append `Vary` (`{ append: true }`) for the negotiated request header so shared caches store separate variants per client preference (see [Caching & Compression](caching-and-compression.md)).

### Connection Info (`src/helper/conninfo/`)

Because each runtime exposes client IP addresses differently (`CF-Connecting-IP` on Workers, `server.requestIP(req)` on Bun, `info.remoteAddr` on Deno), `src/helper/conninfo/` defines the portable `ConnInfo` and `GetConnInfo` interfaces, and each standalone adapter package under `adapters/<platform>/` implements `getConnInfo(c)`. Middlewares like `ipRestriction(getConnInfo, { allowList, denyList })` accept `getConnInfo` by dependency injection so the middleware stays 100% runtime-neutral.

---

## Deep Dive: Zero-Runtime CSS (`src/helper/css/`)

`hono/css` (`css`, `cx`, `keyframes`, `Style`) works hand-in-hand with `src/jsx/` and `src/utils/html.ts` without requiring a PostCSS or bundler plugin (see [JSX Subsystem](jsx.md) and [Streaming & WebSockets](streaming-and-websockets.md)):

- Calling ``css`color: red; padding: 1rem;` `` computes a deterministic hashed class name and attaches an `HtmlEscapedCallback` onto the JSX `StringBuffer`.
- Placing `<Style />` inside `<head>` collects every referenced class rule during `HtmlEscapedCallbackPhase` flushing (`BeforeStream` / `Stringify`), emitting a single deduplicated `<style>` tag with zero client-side runtime JavaScript.
