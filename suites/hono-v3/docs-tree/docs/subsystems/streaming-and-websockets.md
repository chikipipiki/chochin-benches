# CSS, WebSockets, ConnInfo, Handler Composition, and Content Negotiation Helpers (`src/helper/`)

Beyond cookies, HTTP streaming, and SSG (covered in [helpers.md](helpers.md)), five specialized helper modules under `src/helper/` provide core application building blocks shared between server handlers, JSX rendering, and runtime adapters:

- **`hono/css` (`src/helper/css/`)** — Deterministic scoped CSS-in-JS with per-render-tree SSR deduplication and selector sanitization
- **`hono/ws` (`src/helper/websocket/`)** — Dual-mode WebSocket upgrade contract and DOM-free `WSContext`
- **`hono/conninfo` (`src/helper/conninfo/`)** — Zero-runtime type contract for adapter-injected client IP metadata
- **`hono/factory` & `hono/handler` (`src/helper/factory/`, `src/helper/handler/`)** — Typed middleware/handler builders with router-level unpacking and Standard Schema validation
- **`hono/accepts` (`src/helper/accepts/`)** — RFC 9110 quality-and-specificity content negotiation respecting explicit `q=0` exclusions

---

## Scoped CSS Helper (`src/helper/css/`)

`hono/css` (`css`, `cx`, `keyframes`, `viewTransition`, `Style`) compiles tagged-template CSS rules into deterministic hashed class names without a bundler plugin, supporting both buffered/streaming SSR and client-side `hono/jsx/dom` rendering.

### Shared Compilation Kernel (`src/helper/css/common.ts`)

All parsing, minification, hashing, and sanitization live in `src/helper/css/common.ts` (`cssCommon`, `buildStyleString`) so SSR (`src/helper/css/index.ts`) and client DOM rendering (`src/jsx/dom/css.ts`) always compute **byte-for-byte identical class names**:

```text
  css`color: #111; &:hover { color: #0066cc; }`
        │
        ├─► 1. Minify CSS declarations & resolve nested selectors (`cssCommon`)
        ├─► 2. Hash minified CSS deterministically via `toHash()`
        ├─► 3. If custom `classNameSlug` is configured:
        │       • Validate slug via `isValidClassName` / `isValidKeyframeName`
        │       • On invalid slug: fall back to deterministic hash & invoke `onInvalidSlug`
        ├─► 4. Build rule text via `buildStyleString()`
        │       • Escape `</` as `<\/` AFTER minification (blocks `</style>` breakout
        │         even when comments or interpolations join `<` and `/`)
        └─► 5. When combining external classes in `cx()`:
                • Strip external tokens containing `<`, `{`, or `}` (blocks rule injection)
                • On SSR, HTML-escape external class names before marking `isEscaped = true`
```

Why escaping `</` happens *after* minification: minifying CSS comments (`/* ... */`) or whitespace can collapse `<` and `/` from separate template segments into an adjacent `</style>` sequence. Running the `</` → `<\/` escape pass after minification closes that breakout vector completely.

### Per-Render-Tree SSR Deduplication and Streaming Emission

In single-isolate runtimes (Cloudflare Workers, Deno, Bun, Node), storing emitted class names in a module-level `Set` would break immediately: Request 1 would emit `.css-abc { ... }`, and Request 2 would skip emitting the rule, leaving its HTML unstyled.

Instead, `createCssContext()` in `src/helper/css/index.ts` tracks emitted styles per render tree in a **`WeakMap<object, usedClassNameData>`** keyed by the render context object:

1. **Isolation and automatic cleanup:** Concurrent SSR requests have distinct render context objects, so emitted rule sets never collide and garbage-collect automatically when rendering finishes or aborts.
2. **In-buffer `<style>` splicing:** When `<Style />` renders inside `<head>`, it registers an `HtmlEscapedCallback`. For buffered SSR (and any component rendered before `<Style />` flushes), newly discovered rules are spliced directly into `<style id="...">`.
3. **Streaming fallback (`<Suspense>`):** During out-of-order streaming SSR (`renderToReadableStream`), a slow async component inside `<Suspense>` may discover a brand-new CSS rule *after* `<head><style id="...">` has already flushed to the client. `createCssContext()` detects that `<style>` has already flushed and emits a compact inline `<script>` that appends only the new rule into the existing `<style id="...">` element on the page.

```tsx
import { css, cx, keyframes, Style } from 'hono/css'

const fadeIn = keyframes`
  from { opacity: 0; }
  to { opacity: 1; }
`

const cardClass = css`
  padding: 1rem;
  border-radius: 8px;
  animation: ${fadeIn} 200ms ease-out;
`

app.get('/', (c) =>
  c.html(
    <html>
      <head>
        <Style />
      </head>
      <body>
        <section class={cx(cardClass, 'external-utility')}>
          <h1>Scoped styles with zero build step</h1>
        </section>
      </body>
    </html>
  )
)
```

---

## WebSocket Helper (`src/helper/websocket/`)

Cloudflare Workers (`WebSocketPair`), Deno (`Deno.upgradeWebSocket`), and Bun (`server.upgrade` + `Bun.serve` `websocket` hooks) expose incompatible upgrade APIs and socket objects. `src/helper/websocket/index.ts` (`hono/ws`) defines a single runtime-neutral contract built on `defineWebSocketHelper()`, `WSContext`, and `createWSMessageEvent()`.

### Dual-Mode `UpgradeWebSocket` Contract

Every runtime adapter implements its upgrade bridge by calling `defineWebSocketHelper(adapterUpgradeFn)`, which returns a single dual-mode `upgradeWebSocket` function supporting two ergonomic calling conventions:

```text
  Mode 1: Middleware Mode (Declarative Route Registration)
    app.get('/ws', upgradeWebSocket((c) => ({ onMessage(evt, ws) { ... } }), options))
      • Returns a named `async function upgradeWebSocket(c, next)` MiddlewareHandler
      • If the adapter returns `void` (e.g., regular HTTP GET without `Upgrade: websocket`),
        falls through cleanly to `await next()` so fallback HTTP handlers can respond!

  Mode 2: Imperative Mode (Inside a Route Handler)
    app.get('/ws', async (c) => {
      if (!isAuthorized(c)) return c.text('Forbidden', 403)
      return upgradeWebSocket(c, { onMessage(evt, ws) { ... } }, options)
    })
      • Returns `Promise<Response>` directly
      • If the adapter declines the upgrade (returns `void`), throws
        `new Error('Failed to upgrade WebSocket')` immediately rather than returning `undefined`
```

Keeping both modes in one helper gives teams declarative route middleware ergonomics when chaining fallback handlers, and imperative control when conditional business logic or database lookups must decide whether to upgrade.

### Runtime-Neutral `WSContext` and DOM-Free Types

Adapters wrap native runtime sockets in `WSContext` and translate incoming frames through `createWSMessageEvent()`:

- **Portable surface:** `ws.send(source, options?)`, `ws.close(code?, reason?)`, `ws.readyState`, `ws.url`, `ws.protocol`, and `ws.binaryType` work identically across runtimes.
- **Controlled escape hatch:** The underlying runtime-specific socket (e.g., Bun `ServerWebSocket`, Workers `WebSocket`, Deno `WebSocket`) is exposed strictly via `ws.raw` so portable handlers never depend on native socket methods accidentally.
- **Zero DOM lib dependency:** `src/helper/websocket/index.ts` defines its own structural `WSMessageEvent`, `WSBinaryType`, and `WSReadyState` types without referencing `lib.dom.d.ts` (`WebSocketEventMap`, `MessageEvent`, `Window`), ensuring server-only `tsconfig.json` projects compile cleanly.

```ts
import { Hono } from 'hono'
import { upgradeWebSocket } from '@hono/deno' // or @hono/bun, @hono/cloudflare-workers

const app = new Hono()

// Mode 1: Middleware mode with HTTP fallback
app.get(
  '/chat',
  upgradeWebSocket((c) => ({
    onMessage(event, ws) {
      ws.send(`received: ${String(event.data)}`)
    },
    onClose() {
      console.log('socket closed')
    },
  })),
  (c) => c.text('Connect using a WebSocket client')
)

// Mode 2: Imperative mode inside a handler
app.get('/rooms/:id', async (c) => {
  const roomId = c.req.param('id')
  return upgradeWebSocket(c, {
    onMessage(event, ws) {
      ws.send(`[${roomId}] ${String(event.data)}`)
    },
  })
})
```

---

## Connection Info Helper (`src/helper/conninfo/`)

Determining a client's real IP address is strictly platform-dependent: Cloudflare Workers populates `cf-connecting-ip`, Vercel sets `x-real-ip`, Netlify injects `c.env.context.ip`, and Bun/Deno/Node inspect OS socket descriptors. Guessing headers such as `X-Forwarded-For` inside core Hono would silently introduce IP-spoofing vulnerabilities whenever an app runs behind a proxy that does not strip client-supplied forwarding headers.

### Type-Only Boundary + Dependency Injection

`src/helper/conninfo/` (`src/helper/conninfo/types.ts` and `index.ts`) intentionally exports **zero runtime code**—only TypeScript types:

- **`ConnInfo`:** `{ remote: NetAddrInfo }`
- **`NetAddrInfo`:** `{ transport?: 'tcp' | 'udp'; address?: string; addressType?: AddressType; port?: number }`
- **`AddressType`:** `'IPv6' | 'IPv4'`
- **`GetConnInfo`:** `(c: Context) => ConnInfo`

Because `hono/conninfo` contains only types, importing it erases completely from bundled JavaScript. Concrete lookup logic lives exclusively inside each standalone runtime adapter (`adapters/<platform>/src/conninfo.ts`), reading only that platform's authoritative source.

Core middlewares needing client addresses—such as `ipRestriction`—accept `getConnInfo: GetConnInfo` by **dependency injection**, letting apps use either a built-in adapter export or a custom reverse-proxy extractor:

```ts
import type { GetConnInfo } from 'hono/conninfo'
import { ipRestriction } from 'hono/ip-restriction'
import { getConnInfo } from '@hono/cloudflare-workers'

// Safe handling of optional `address` (some runtimes may omit remote address)
app.get('/whoami', (c) => {
  const { remote } = getConnInfo(c)
  return c.json({ ip: remote.address ?? 'unknown', family: remote.addressType })
})

// Custom reverse-proxy injector behind a trusted internal ingress
const trustedProxyConnInfo: GetConnInfo = (c) => ({
  remote: {
    address: c.req.header('x-internal-client-ip'),
  },
})

app.use('/admin/*', ipRestriction(trustedProxyConnInfo, { allowList: ['10.0.0.0/8'] }))
```

Always handle `remote.address === undefined` defensively—some serverless triggers or unit-test `app.request()` calls cannot determine a socket IP.

---

## Factory and Handler Composition Helpers (`src/helper/factory/`, `src/helper/handler/`)

Extracting handlers and middlewares out of inline `app.get(...)` calls is necessary in large codebases, yet naive extraction loses TypeScript inference for `Env`, `Variables`, and validator `Input`—or hides composed middlewares inside an opaque wrapper closure that defeats `HonoBase`'s single-handler fast path and `inspectRoutes()`.

### `createFactory()` and `defineMiddleware()`

- **`defineMiddleware()`** (and `factory.createMiddleware()`) is a **zero-overhead identity function** at runtime—it simply returns the passed middleware untouched while preserving full `Env` and `Input` type inference.
- **`createFactory<AppEnv>({ defaultAppOptions, initApp })`** binds shared `Env` types, default `HonoOptions`, and an `initApp(app)` hook for `factory.createApp()`, while delegating `defineHandler` / `createHandlers` / `defineMiddleware` without adding extra runtime wrapper frames.

### Router-Level Unpacking via `composeHandlers()` and `[HANDLER_PARTS]`

`composeHandlers(...handlers)` in `src/helper/handler/compose-handlers.ts` combines a chain of middlewares and a leaf handler into a reusable unit without paying a nested-composer penalty at request time:

```text
  const getOrder = composeHandlers(requireAuth, validateId, loadOrder)
        │
        ├─► If handlers.length === 1:
        │     Returns handlers[0] completely untouched (zero wrapper!)
        │
        ├─► If handlers.length > 1:
        │     1. Attaches `[HANDLER_PARTS]: handlers` onto the returned function
        │     2. When passed to `app.get('/orders/:id', getOrder)`:
        │          HonoBase.#addRoute sees `[HANDLER_PARTS]` and unpacks each
        │          middleware/handler directly onto the router as if the caller
        │          had written `app.get('/orders/:id', requireAuth, validateId, loadOrder)`!
        │          • Preserves `inspectRoutes()` visibility for every middleware
        │          • Avoids nested `compose()` frames per request
        │     3. When invoked standalone (e.g., unit test `await getOrder(c, next)`):
        │          Executes an inline `c.errorHandler`-aware dispatch loop so error
        │          semantics match router-hosted execution!
```

Any custom handler-combining helper built on Hono that wraps multiple middlewares should follow this exact `[HANDLER_PARTS]` convention so `HonoBase.#addRoute` flattens them during route registration.

### Declarative Standard Schema Handlers with `defineHandler()`

`defineHandler()` in `src/helper/handler/define-handler.ts` builds directly on `composeHandlers()` to provide typed request/response validation via the **Standard Schema** interface (supporting Zod, Valibot, ArkType, or custom Standard Schema validators with zero Hono runtime dependencies):

1. **Request validation:** Validates configured targets (`query`, `param`, `header`, `cookie`, `json`, `form`) before executing the handler body; validation failures throw **`HTTPException(400)`**.
2. **Response validation:** When an output schema is configured, validates the handler's return value before emitting the response; schema mismatches throw **`HTTPException(500)`** (signaling a server contract bug rather than a client error).
3. **Automatic `toResponse()` conversion:** Converts plain return values (objects, strings, `Response`) cleanly into Web Standard `Response` objects.
4. **Introspection metadata (`.validations`):** Attaches `.validations` metadata onto both the outer composed function and the inner leaf handler so OpenAPI generators, route inspectors, and test harnesses can introspect route schemas statically without executing handlers.

```ts
import { createFactory } from 'hono/factory'
import { composeHandlers } from 'hono/handler'

type AppEnv = {
  Bindings: { DB: D1Database }
  Variables: { tenantId: string }
}

const factory = createFactory<AppEnv>({
  initApp(app) {
    app.use('*', async (c, next) => {
      c.set('tenantId', c.req.header('x-tenant-id') ?? 'public')
      await next()
    })
  },
})

const requireTenant = factory.createMiddleware(async (c, next) => {
  if (c.get('tenantId') === 'public') {
    return c.text('Tenant header required', 400)
  }
  await next()
})

// Unpacked directly onto HonoBase's router via [HANDLER_PARTS]
export const listInvoices = composeHandlers(requireTenant, (c) => {
  return c.json({ tenant: c.get('tenantId'), invoices: [] })
})

const app = factory.createApp()
app.get('/invoices', listInvoices)
```

---

## Content Negotiation Helper (`src/helper/accepts/`)

`accepts(c, options)` (`src/helper/accepts/accepts.ts`) negotiates representations across `Accept`, `Accept-Language`, and `Accept-Encoding` using linear-time parsing (`parseAccept()` from `src/utils/accept.ts`) and RFC 9110 §12.5.1 specificity rules.

### Quality, Specificity, and Exact-Exclusion Semantics (`defaultMatch`)

A subtle bug in naive content-negotiation implementations is discarding `q=0` entries *before* wildcard matching. Consider a client sending:

```http
Accept: text/html;q=0, text/*;q=1
```

Under RFC 9110 §12.5.1, `text/html;q=0` explicitly **excludes** `text/html`—the broader `text/*;q=1` subtype wildcard MUST NOT override a more specific exact rejection.

`accepts()` and `defaultMatch()` handle every edge case cleanly:

```text
  Incoming header (e.g. `Accept: text/html;q=0, text/*;q=0.9, application/json;q=0.8`)
        │
        ├─► 1. Missing header? -> Return `options.default` immediately
        ├─► 2. Parse header via `parseAccept()` (linear scan, no ReDoS)
        ├─► 3. Record EVERY exact-specificity entry (INCLUDING `q=0`!) in `exactTypes`
        ├─► 4. Filter out candidates with `q <= 0`
        ├─► 5. Sort remaining entries by:
        │       (a) descending quality `q`
        │       (b) descending specificity:
        │             exact (`text/html`)      = 3
        │             subtype wildcard (`text/*`) = 2
        │             universal wildcard (`*/*` or `*`) = 1
        ├─► 6. Match case-insensitively against `options.supports`:
        │       • Exact entry matches exact supported type
        │       • Subtype wildcard (`type/*`) matches ONLY supported types NOT in `exactTypes`
        │       • Universal wildcard (`*` / `*/*`) does NOT match inside `matchType()`,
        │         falling through deterministically to `options.default`
        └─► 7. Return the caller's ORIGINAL `options.supports` string (preserving casing!)
```

### Preserving Caller Casing and Customizing Wildcards

- **Case-insensitive compare, original-case return:** When `supports: ['en-US', 'ja-JP']` matches an incoming `Accept-Language: en-us, ja;q=0.8`, `accepts()` compares case-insensitively and returns `'en-US'` verbatim from `options.supports`.
- **Canonical default on `*/*`:** Because `*/*` does not match inside `matchType()`, browsers or `curl` sending `Accept: */*` deterministically receive `options.default` rather than an arbitrary first item.
- **Custom matchers:** Applications that specifically want `*/*` to select the first entry in `supports`—or need custom vendor media-type matching—can pass a custom `match` function in `acceptsOptions`.

```ts
import { accepts } from 'hono/accepts'

app.get('/reports/:id', (c) => {
  const mediaType = accepts(c, {
    header: 'Accept',
    supports: ['application/json', 'text/csv', 'text/html'],
    default: 'application/json',
  })

  // Always append Vary when response changes by a negotiated request header
  c.header('Vary', 'Accept', { append: true })

  if (mediaType === 'text/csv') {
    return c.text('id,total\n1,42', 200, { 'Content-Type': 'text/csv; charset=utf-8' })
  }
  if (mediaType === 'text/html') {
    return c.html('<table><tr><td>1</td><td>42</td></tr></table>')
  }
  return c.json({ id: c.req.param('id'), total: 42 })
})
```

---

## Troubleshooting and Common Pitfalls

| Symptom | Cause | Fix |
|---|---|---|
| `<Style />` missing rules from async `<Suspense>` components | Rendering string without flushing `HtmlEscapedCallbackPhase` callbacks, or omitting `<Style />` in `<head>` | Place `<Style />` inside `<head>` and render via `c.html()` or `renderToReadableStream()` |
| Custom `classNameSlug` ignored in `hono/css` | Slug failed `isValidClassName` / `isValidKeyframeName` validation | Inspect `onInvalidSlug` callback and ensure slugs conform to valid CSS identifier syntax |
| `upgradeWebSocket` throws `Error: Failed to upgrade WebSocket` | Invoked imperatively on a non-WebSocket HTTP request | Either check `c.req.header('upgrade')` first or use middleware mode (`app.get('/ws', upgradeWebSocket(...), fallback)`) |
| `getConnInfo(c).remote.address` is `undefined` | Running under `app.request()` unit test or platform trigger without socket/header IP | Handle `undefined` safely; supply test headers (`cf-connecting-ip`, `x-real-ip`) or inject a mock `GetConnInfo` in tests |
| `accepts()` returns `default` when client sends `Accept: text/html;q=0, text/*;q=1` | Working as intended per RFC 9110 §12.5.1: exact `q=0` exclusion overrides `text/*` | Only return non-excluded `supports` entries, or pass a custom `match` function if non-RFC behavior is required |
| Middlewares inside custom wrapper missing from `showRoutes(app)` | Custom wrapper did not attach `[HANDLER_PARTS]` | Use `composeHandlers()` from `hono/handler` instead of manual closure wrapping |

---

## Deep Dive: `hono/css` Streaming SSR Emission and Sanitization Matrix

Understanding what `createCssContext()` (`src/helper/css/index.ts`) emits during buffered SSR versus streaming `<Suspense>` SSR helps teams debug missing styles or CSP interactions:

```text
  Case A: Buffered SSR (or component renders BEFORE <Style /> flushes)
    <html>
      <head>
        <style id="hono-style">
          .css-1a2b3c{padding:1rem;border-radius:8px}
        </style>
      </head>
      <body><section class="css-1a2b3c">...</section></body>
    </html>

  Case B: Streaming SSR (<Suspense> resolves AFTER <head><Style /></head> flushed)
    Chunk 1 (t = 0ms):
      <html><head><style id="hono-style">.css-shell{...}</style></head>
      <body><template id="H:0"></template>Loading...<!--/$--></body></html>

    Chunk 2 (t = 80ms, async child introduces `.css-9f8e7d` not yet seen in this WeakMap):
      <template data-hono-target="H:0"><div class="css-9f8e7d">Loaded</div></template>
      <script>/* appends `.css-9f8e7d{...}` into document.getElementById('hono-style') */</script>
```

### CSS Helper Sanitization Rules Summary

| Input Surface | Malicious / Edge Input | Defense in `src/helper/css/common.ts` & `index.ts` |
|---|---|---|
| Template CSS rule body | ``css`content: "</style><script>alert(1)</script>";` `` | `buildStyleString()` escapes `</` → `<\/` **after** minification, defeating comment-bridged breakout |
| Custom `classNameSlug` | `(hash, label) => `${label} { body { display: none } }`` | Validated via `isValidClassName` / `isValidKeyframeName`; invalid slugs fall back to deterministic `toHash()` and invoke `onInvalidSlug` |
| External `cx()` class tokens | `cx(baseClass, 'btn } body{color:red} <script>')` | Tokens containing `<`, `{`, or `}` are stripped in `common.ts`; remaining external class names are HTML-escaped on SSR before setting `isEscaped = true` |
| Concurrent SSR requests | Request A and Request B both render `cardClass` | Tracked per render-tree context object in `WeakMap<object, usedClassNameData>`, so both requests emit `.css-...` independently and free memory upon completion |

---

## Deep Dive: `defineHandler()` Standard Schema Validation and Introspection

`defineHandler()` (`src/helper/handler/define-handler.ts`) pairs `composeHandlers()`'s router-level `[HANDLER_PARTS]` unpacking with declarative Standard Schema request/response validation and static `.validations` introspection:

```text
  defineHandler({
    validate: {
      param: paramSchema,    // Standard Schema v1 (Zod, Valibot, ArkType, custom)
      json: bodySchema,
      response: outputSchema,
    },
    middleware: [requireAuth],
    handler: (c) => {
      const { id } = c.req.valid('param')
      const payload = c.req.valid('json')
      return { id, updated: payload.name } // plain object converted via toResponse()!
    },
  })
        │
        ├─► Request validation fails  ──► throws `HTTPException(400)` (reaches app.onError)
        ├─► Handler returns plain val ──► converted via `toResponse()` into Web Response
        ├─► Response validation fails ──► throws `HTTPException(500)` (server contract bug!)
        └─► Introspection metadata    ──► `.validations` attached to BOTH outer composed
                                          function and leaf handler for OpenAPI / tooling
```

### Why `[HANDLER_PARTS]` Unpacking Matters at Scale

When an application registers 200 endpoints built with `composeHandlers()` or `defineHandler()`:
- `HonoBase.#addRoute` detects `[HANDLER_PARTS]` on each composed function and registers every constituent middleware and leaf handler flat onto `this.router`.
- Routes with a single handler (`handlers.length === 1`) skip wrapper creation altogether, staying on `HonoBase`'s zero-async single-handler fast path.
- `inspectRoutes(app)` and `showRoutes(app)` display the exact middleware chain and handler names rather than opaque anonymous wrappers.
- Calling a composed handler directly in a unit test (`await handler(c, next)`) still routes errors through `c.errorHandler` via the inline dispatch fallback on the composed function.

---

## Deep Dive: `accepts()` Content Negotiation Edge-Case Matrix

`defaultMatch()` in `src/helper/accepts/accepts.ts` implements RFC 9110 §12.5.1 precedence—quality `q` first, then specificity (`exact = 3` > `subtype wildcard = 2` > `universal wildcard = 1`), while preventing wildcards from re-enabling explicitly excluded (`q=0`) exact types:

| Incoming Header | `supports` | `default` | Selected Output | Why |
|---|---|---|---|---|
| *(header missing)* | `['application/json', 'text/html']` | `'application/json'` | `'application/json'` | Missing header short-circuits to `options.default` |
| `Accept: text/html;q=0.9, application/json;q=0.8` | `['application/json', 'text/html']` | `'application/json'` | `'text/html'` | Higher quality `0.9 > 0.8` wins |
| `Accept: text/*;q=0.9, text/plain;q=0.9` | `['text/html', 'text/plain']` | `'text/html'` | `'text/plain'` | Equal quality `0.9`: exact (`3`) beats subtype wildcard (`2`) |
| `Accept: text/html;q=0, text/*;q=1` | `['text/html', 'application/json']` | `'application/json'` | `'application/json'` | `text/html` recorded in `exactTypes` before filtering `q <= 0`, blocking `text/*` from matching `text/html` |
| `Accept: text/html;q=0, text/*;q=1` | `['text/html', 'text/plain']` | `'text/html'` | `'text/plain'` | `text/*` skips excluded `text/html` and matches non-excluded `text/plain` |
| `Accept: */*` | `['text/csv', 'application/json']` | `'application/json'` | `'application/json'` | Universal wildcard (`*/*` / `*`) does not match in `matchType()`, falling back deterministically to `default` |
| `Accept-Language: en-us;q=0.9, ja-jp;q=0.5` | `['ja-JP', 'en-US']` | `'ja-JP'` | `'en-US'` | Case-insensitive RFC comparison returns caller's original `'en-US'` casing from `supports` |

### Writing a Custom `match` Function for `accepts()`

When an endpoint intentionally wants `*/*` to pick the first entry in `supports` (or needs custom structured-suffix matching such as `application/vnd.api+json`), supply `match` in `acceptsOptions`:

```ts
import { accepts } from 'hono/accepts'

app.get('/feed', (c) => {
  const chosen = accepts(c, {
    header: 'Accept',
    supports: ['application/atom+xml', 'application/json'],
    default: 'application/json',
    match: (acceptsList, config) => {
      if (acceptsList.some((a) => a.type === '*/*' && a.q > 0)) {
        return config.supports[0]
      }
      return config.default
    },
  })
  c.header('Vary', 'Accept', { append: true })
  return c.text(`Selected: ${chosen}`)
})
```

---

## Testing Dual-Mode WebSockets, `[HANDLER_PARTS]`, and `accepts()`

Because `defineWebSocketHelper()`, `composeHandlers()`, and `accepts()` are pure Web-Standard helpers, their core contracts can be unit-tested in-process without starting real sockets:

```ts
import { Hono } from '../hono'
import { defineWebSocketHelper } from '../helper/websocket'
import { composeHandlers } from '../helper/handler/compose-handlers'
import { accepts } from '../helper/accepts'

describe('helper contracts', () => {
  it('supports both middleware fallthrough and imperative throw in defineWebSocketHelper', async () => {
    const upgradeWebSocket = defineWebSocketHelper((c) => {
      if (c.req.header('upgrade') !== 'websocket') {
        return // decline non-upgrade request
      }
      return new Response(null, { status: 200, headers: { 'x-upgraded': '1' } })
    })

    const app = new Hono()
    app.get('/mw', upgradeWebSocket(() => ({})), (c) => c.text('http-fallback'))
    app.get('/imp', (c) => upgradeWebSocket(c, {}))
    app.onError((err, c) => c.text(err.message, 500))

    // Middleware mode falls through to next() when adapter returns void
    const mwRes = await app.request('/mw')
    expect(mwRes.status).toBe(200)
    expect(await mwRes.text()).toBe('http-fallback')

    // Imperative mode throws 'Failed to upgrade WebSocket' when adapter returns void
    const impRes = await app.request('/imp')
    expect(impRes.status).toBe(500)
    expect(await impRes.text()).toBe('Failed to upgrade WebSocket')
  })

  it('unpacks composeHandlers parts onto HonoBase router identically to inline registration', async () => {
    const order: string[] = []
    const mw = async (_c: any, next: any) => {
      order.push('mw:before')
      await next()
      order.push('mw:after')
    }
    const composed = composeHandlers(mw, (c) => {
      order.push('handler')
      return c.text('ok')
    })

    const app = new Hono()
    app.get('/items', composed)
    const res = await app.request('/items')
    expect(res.status).toBe(200)
    expect(order).toEqual(['mw:before', 'handler', 'mw:after'])
  })

  it('blocks subtype wildcards from overriding exact q=0 exclusions in accepts()', async () => {
    const app = new Hono()
    app.get('/neg', (c) =>
      c.text(
        accepts(c, {
          header: 'Accept',
          supports: ['text/html', 'application/json'],
          default: 'application/json',
        })
      )
    )
    const res = await app.request('/neg', {
      headers: { Accept: 'text/html;q=0, text/*;q=1' },
    })
    expect(await res.text()).toBe('application/json')
  })
})
```

---

## See Also

- [Helpers Subsystem](helpers.md) — Core helper catalog, cookies, reverse proxy, HTTP streaming, and SSG
- [JSX Subsystem](jsx.md) — `StringBuffer` SSR pipeline, `<Suspense>` streaming, and `HtmlEscapedCallbackPhase`
- [JSX-DOM Client Runtime](jsx-dom.md) — How `src/jsx/dom/css.ts` shares `src/helper/css/common.ts` with SSR
- [Edge Adapters](edge-adapters.md) — Platform implementations of `upgradeWebSocket` and `getConnInfo`
- [Security Engineering Guide](../security.md) — Escaping, ReDoS avoidance, and `Vary` hygiene
