# Edge and Service Worker Adapters (`adapters/`)

Unlike event-driven serverless gateways (AWS Lambda API Gateway, ALB, CloudFront Lambda@Edge) that serialize HTTP requests into proprietary JSON envelopes, modern edge runtimes and browser Service Workers speak Web Standard `Request` and `Response` natively. Hono's edge adapters—`@hono/cloudflare-workers`, `@hono/cloudflare-pages`, `@hono/vercel`, `@hono/netlify`, and `@hono/service-worker`—stay deliberately thin: they invoke `app.fetch(...)` directly with zero body buffering and confine platform-specific bindings (KV asset streams, `WebSocketPair`, `ExecutionContext`, `FetchEvent`, and authoritative client IP headers) strictly inside each standalone package.

---

## Edge Runtime Comparison Matrix

| Adapter Package | Invocation Entry | `app.fetch(...)` Arguments | `getConnInfo` Source | Static Assets & WebSockets |
|---|---|---|---|---|
| `@hono/cloudflare-workers` (`adapters/cloudflare-workers`) | Native module syntax: `export default app` (no `handle()` wrapper) | `app.fetch(request, env, ctx)` called directly by `workerd` | `cf-connecting-ip` header | `serveStatic` (KV asset streams, deprecated in favor of Workers Static Assets); `upgradeWebSocket` (`WebSocketPair`) |
| `@hono/cloudflare-pages` (`adapters/cloudflare-pages`) | `export const onRequest = handle(app)` | `app.fetch(context.request, { ...context.env, eventContext: context }, context)` | `cf-connecting-ip` header | `serveStatic` over Pages `ASSETS` binding |
| `@hono/vercel` (`adapters/vercel`) | `export const GET = handle(app)` (Edge & Functions) | `app.fetch(req)` directly | `x-real-ip` header | Served by Vercel platform routing |
| `@hono/netlify` (`adapters/netlify`) | `export default handle(app)` (Edge & Functions) | `app.fetch(req, { context })` | `c.env.context?.ip` | Served by Netlify platform routing |
| `@hono/service-worker` (`adapters/service-worker`) | `fire(app, options)` or `self.addEventListener('fetch', handle(app, options))` | `app.fetch(evt.request, {}, evt)` inside `evt.respondWith(...)` | — | Cache API / fallback `opts.fetch(evt.request)` on `404` |

Every adapter package under `adapters/<platform>/` is independently publishable and never imports from any sibling `adapters/<other>/` package.

---

## Cloudflare Workers Adapter (`adapters/cloudflare-workers/`)

Cloudflare Workers natively invokes ES-module default exports whose `.fetch(request, env, ctx)` method matches Hono's `app.fetch` signature. Consequently, `@hono/cloudflare-workers` intentionally does **not** ship a redundant `handle(app)` wrapper—most Workers applications simply `export default app`.

Instead, `@hono/cloudflare-workers` exists to isolate three `workerd`-only runtime primitives inside its package boundary so core `src/` stays completely free of Cloudflare globals (`WebSocketPair`, `__STATIC_CONTENT`, `__STATIC_CONTENT_MANIFEST`) and non-standard `ResponseInit` fields (`webSocket`):

```text
  Cloudflare Workers (`workerd`)
    │
    │ export default app  ──►  app.fetch(request, env, ctx)
    │
    ├── Static KV Assets (legacy):
    │     @hono/cloudflare-workers/serveStatic (ES-module wrapper)
    │       └─► getContentFromKVAsset() -> reads manifest + KV `{ type: 'stream' }`
    │           └─► delegates path validation & MIME to core `hono/serve-static`
    │
    ├── WebSockets:
    │     @hono/cloudflare-workers/upgradeWebSocket
    │       └─► defineWebSocketHelper (hono/ws)
    │           └─► new WebSocketPair() -> server.accept()
    │               └─► returns `new Response(null, { status: 101, webSocket: client })`
    │
    └── Client Connection Info:
          @hono/cloudflare-workers/getConnInfo
            └─► reads authoritative `cf-connecting-ip` request header
```

### 1. Streaming KV Assets (`getContentFromKVAsset` & `serveStatic`)

In `adapters/cloudflare-workers/src/utils.ts` and `src/serve-static.ts`:

- **Manifest & namespace lookup:** `getContentFromKVAsset()` resolves hashed static asset keys from `options.manifest` or the runtime global `__STATIC_CONTENT_MANIFEST`, and reads KV entries from `options.namespace`, `c.env.__STATIC_CONTENT`, or global `__STATIC_CONTENT`.
- **Zero-buffer streaming (`{ type: 'stream' }`):** KV values are fetched via `namespace.get(key, { type: 'stream' })` so static files stream directly through core `hono/serve-static` without buffering full assets into Workers isolate memory.
- **ES-module root export:** The package root (`adapters/cloudflare-workers/src/index.ts`) re-exports the ES-module `serveStatic` wrapper (`serve-static-module.ts`), omitting the legacy Service-Worker-syntax `namespace` option so module Workers get clean, properly typed options.
- **Deprecation note:** `serveStatic` in `@hono/cloudflare-workers` targets Cloudflare's legacy Workers Sites KV asset model and is **deprecated in favor of Cloudflare Static Assets** (`[assets]` in `wrangler.toml` / `wrangler.jsonc`). New static-serving features belong in core `hono/serve-static` rather than expanding KV asset code.

### 2. Workers WebSockets (`WebSocketPair`)

`upgradeWebSocket` in `adapters/cloudflare-workers/src/websocket.ts` builds directly on `defineWebSocketHelper` from `hono/ws`:

1. Instantiates `const { 0: client, 1: server } = new WebSocketPair()`.
2. Calls `server.accept()` immediately so the server half begins receiving frames.
3. Wraps `server` in a portable `WSContext` and wires `message`, `close`, and `error` listeners using `createWSMessageEvent()`.
4. Returns `new Response(null, { status: 101, webSocket: client })`—keeping Cloudflare's non-standard `webSocket` property on `ResponseInit` strictly inside `adapters/cloudflare-workers/`.
5. **Why `onOpen` is omitted from the TypeScript signature:** On Cloudflare Workers, calling `server.accept()` transitions the socket into an open state synchronously without emitting a browser-style `open` event. Accordingly, `@hono/cloudflare-workers` types its event callbacks as `Omit<WSEvents<WebSocket>, 'onOpen'>` so TypeScript stops developers from registering an `onOpen` handler that `workerd` will never fire. Perform initialization logic directly inside the `upgradeWebSocket((c) => { ... })` factory before returning the event handlers.

```ts
import { Hono } from 'hono'
import { upgradeWebSocket, getConnInfo } from '@hono/cloudflare-workers'

type Bindings = {
  DB: D1Database
  CACHE: KVNamespace
}

const app = new Hono<{ Bindings: Bindings }>()

app.get('/ip', (c) => {
  const { remote } = getConnInfo(c)
  return c.json({ ip: remote.address })
})

app.get(
  '/ws',
  upgradeWebSocket((c) => {
    // Run per-connection setup here (Workers does not emit `onOpen`)
    const clientIp = getConnInfo(c).remote.address
    return {
      onMessage(event, ws) {
        ws.send(`[${clientIp ?? 'unknown'}] ${String(event.data)}`)
      },
      onClose() {
        console.log('Worker WebSocket closed')
      },
    }
  })
)

// Native Workers module export — no handle() wrapper required
export default app
```

### 3. `ExecutionContext` (`waitUntil` & `passThroughOnException`)

When Cloudflare invokes `export default app`, Hono receives `ctx` as the third argument to `app.fetch(request, env, ctx)` and exposes it via `c.executionCtx`:

- Use `c.executionCtx.waitUntil(promise)` for non-blocking post-response tasks (analytics flushes, asynchronous `cache()` writes, audit logs) so `workerd` does not cancel pending promises when the HTTP response finishes streaming.
- If you wrap `app.fetch` inside a custom Worker `fetch` handler (for example, to combine Hono with a `scheduled` cron handler or Queue consumer), **always forward all three arguments**:

```ts
export default {
  fetch(request: Request, env: Bindings, ctx: ExecutionContext) {
    return app.fetch(request, env, ctx)
  },
  async scheduled(event: ScheduledEvent, env: Bindings, ctx: ExecutionContext) {
    ctx.waitUntil(runScheduledJob(env))
  },
}
```

---

## Cloudflare Pages Adapter (`adapters/cloudflare-pages/`)

Cloudflare Pages Functions receive a single `EventContext` object (`{ request, env, params, waitUntil, next, data }`) rather than three separate `(request, env, ctx)` arguments. `@hono/cloudflare-pages` bridges that signature via `handle(app)`:

```ts
// functions/api/[[route]].ts
import { Hono } from 'hono'
import { handle } from '@hono/cloudflare-pages'

const app = new Hono().basePath('/api')
app.get('/hello', (c) => c.json({ message: 'Hello from Pages Functions' }))

export const onRequest = handle(app)
```

`handle(app)` forwards `context.request`, exposes bindings and `eventContext` on `c.env`, and wires `context` as `executionCtx` so `c.executionCtx.waitUntil(...)` works identically to Workers. For static asset passthrough inside catch-all Pages Functions, `@hono/cloudflare-pages` also exports `serveStatic` delegating to Pages' `ASSETS` binding.

---

## Thin Web-Standard `handle(app)` Adapters

Vercel Edge/Functions, Netlify Functions/Edge, and browser Service Workers already provide native Web Standard `Request` objects and expect native `Response` objects back. Each adapter stays ~10–40 lines long, delegating straight to `app.fetch(...)` with **zero request or response buffering** so streaming responses (`streamSSE`, `streamText`, streaming JSX) flow zero-copy end to end.

### Vercel Adapter (`adapters/vercel/`)

`@hono/vercel` (`adapters/vercel/src/handler.ts` and `src/conninfo.ts`) wraps Next.js App Router Route Handlers and Vercel Serverless/Edge Functions cleanly:

- **`handle(app)`:** Passes the incoming Web `Request` straight into `app.fetch(req)` without copying bodies or rewriting headers.
- **`getConnInfo(c)`:** Reads Vercel's authoritative `x-real-ip` header and returns `{ remote: { address, addressType } }`.

```ts
// app/api/[[...route]]/route.ts (Next.js App Router on Vercel)
import { Hono } from 'hono'
import { handle, getConnInfo } from '@hono/vercel'

const app = new Hono().basePath('/api')

app.get('/ping', (c) => {
  const { remote } = getConnInfo(c)
  return c.json({ pong: true, ip: remote.address })
})

export const GET = handle(app)
export const POST = handle(app)
export const PUT = handle(app)
export const DELETE = handle(app)
```

### Netlify Adapter (`adapters/netlify/`)

Netlify Edge Functions and Functions v2 invoke handlers with two arguments: `(req: Request, context: Context)`.

- **`handle(app)` (`adapters/netlify/src/handler.ts`):** Calls `app.fetch(req, { context })`. Wrapping Netlify's `context` inside `{ context }` keeps `c.env` consistently shaped as a plain bindings object across Hono adapters rather than putting platform methods directly at the root of `c.env`.
- **`getConnInfo(c)` (`adapters/netlify/src/conninfo.ts`):** Reads Netlify's injected `c.env.context?.ip` directly (never trusting spoofable client headers).

```ts
// netlify/edge-functions/api.ts
import { Hono } from 'hono'
import { handle, getConnInfo } from '@hono/netlify'
import type { Context as NetlifyContext } from '@netlify/edge-functions'

type Bindings = {
  context: NetlifyContext
}

const app = new Hono<{ Bindings: Bindings }>().basePath('/api')

app.get('/geo', (c) => {
  const { remote } = getConnInfo(c)
  return c.json({
    ip: remote.address,
    country: c.env.context.geo?.country?.code,
  })
})

export default handle(app)
```

### Browser Service Worker Adapter (`adapters/service-worker/`)

Running Hono inside a browser Service Worker enables offline-first local APIs, request interception, mock backends, and edge-identical routing directly in the browser.

`@hono/service-worker` (`adapters/service-worker/src/handler.ts` and `src/index.ts`) bridges `FetchEvent` cleanly with two exports:

- **`handle(app, options?)`:** Returns a `(evt: FetchEvent) => void` listener that:
  1. Calls `evt.respondWith(...)`.
  2. Invokes `app.fetch(evt.request, {}, evt)`—passing `evt` itself as the execution context so `c.executionCtx.waitUntil(...)` maps straight onto `FetchEvent.waitUntil(...)`.
  3. Checks whether the app returned `404`: if so, falls back to calling **`opts.fetch(evt.request)`** (defaulting to **`globalThis.fetch.bind(globalThis)`**) so unhandled browser requests (images, CSS, third-party scripts, static assets) pass straight through to the network instead of failing with a 404.
- **`fire(app, options?)`:** A thin convenience wrapper that calls `addEventListener('fetch', handle(app, options))`.

**Why `globalThis.fetch.bind(globalThis)` is mandatory:** In browsers, detaching `fetch` from `globalThis` (e.g., assigning `const fn = globalThis.fetch; fn(req)` or storing it as `opts.fetch`) throws `TypeError: Failed to execute 'fetch' on 'WorkerGlobalScope': Illegal invocation`. Binding `globalThis.fetch.bind(globalThis)` prevents that crash when falling through on `404`.

```ts
// sw.ts (Browser Service Worker)
import { Hono } from 'hono/tiny' // Ideal preset for minimal Service Worker bundle size
import { fire } from '@hono/service-worker'

const app = new Hono()

app.get('/sw-api/health', (c) => {
  // Uses FetchEvent.waitUntil under the hood
  c.executionCtx.waitUntil(caches.open('sw-v1'))
  return c.json({ offlineReady: true })
})

// Unmatched requests (404) automatically fall through to globalThis.fetch(evt.request)
fire(app)
```

If a Service Worker intentionally wants Hono to own `404` responses instead of falling through to the network, either register a custom `app.notFound(...)` returning a non-404 status or pass a custom `fetch` option in `fire(app, { fetch: ... })`.

---

## Deployment & Operational Checklist for Edge Adapters

1. **Choose the right preset for bundle budgets:** Use `hono` for standard Workers/Vercel/Netlify apps, `hono/tiny` for size-sensitive browser Service Workers, and `hono/quick` for cold-start-sensitive serverless functions.
2. **Never read `process.env` in shared handlers:** On Cloudflare Workers, Cloudflare Pages, and Service Workers, environment bindings live on `c.env`. Use `env(c)` from `hono/adapter` in shared code so the same routes run across Workers, Netlify, Vercel, Bun, Deno, and Node.
3. **Preserve `ExecutionContext` forwarding:** Always pass `ctx` (Workers), `context` (Pages), or `evt` (Service Worker) as the third argument to `app.fetch` so `cache()` and `waitUntil()` never throw `Error: This context has no ExecutionContext`.
4. **Use `nodejs_compat` only when required:** Pure Hono apps run on `workerd` with zero compatibility flags. Enable `nodejs_compat` only if you import `hono/context-storage` (`node:async_hooks`) or third-party Node packages.
5. **Validate `getConnInfo` availability in local dev:** Local dev servers and unit tests via `app.request()` may omit `cf-connecting-ip`, `x-real-ip`, or `c.env.context.ip`. Always guard `getConnInfo(c).remote.address ?? 'unknown'`.

---

## Troubleshooting Edge Adapter Issues

| Symptom | Cause | Fix |
|---|---|---|
| `onOpen` never fires in Cloudflare Workers WebSocket handler | `workerd` does not emit an `open` event on `server.accept()` | Move socket setup logic directly into the `upgradeWebSocket((c) => { ... })` factory body |
| `Error: This context has no ExecutionContext` on Workers | Custom `fetch(req, env, ctx)` wrapper called `app.fetch(req, env)` without forwarding `ctx` | Forward all three arguments: `return app.fetch(req, env, ctx)` |
| `TypeError: Illegal invocation` in Service Worker fallback | Unbound `fetch` reference passed as `options.fetch` | Use default `fire(app)` or pass `globalThis.fetch.bind(globalThis)` |
| Service Worker intercepts static CSS/JS with 404 | Custom `app.all('*', ...)` matched everything before 404 fallback could trigger | Scope Hono routes to `/sw-api/*` so unmatched asset requests return 404 and fall through to `opts.fetch` |
| `c.env.context` is `undefined` on Netlify | Route invoked outside `@hono/netlify` `handle(app)` (e.g., unit test) | Pass `{ context: mockContext }` as the `env` argument in `app.request('/path', {}, { context })` |

---

## Deep Dive: Cloudflare Workers KV Assets vs. Cloudflare Static Assets

Understanding the two generations of static file serving on Cloudflare Workers avoids confusion when maintaining existing deployments or migrating to current Workers infrastructure:

### Legacy Workers Sites KV Path (`@hono/cloudflare-workers`)

Inside `adapters/cloudflare-workers/src/utils.ts` (`getContentFromKVAsset`) and `src/serve-static.ts`:

```text
  Request: GET /assets/app.js
    │
    ├─► Core `hono/serve-static`:
    │     1. Validates path (`tryDecodeURI`, rejects `%`, `.`, `..`, `//`, `\`)
    │     2. Joins `root` + path and checks `precompressed` sidecar order (`.br`, `.zst`, `.gz`)
    │     3. Invokes Workers adapter's `getContent(path, c)`
    │
    └─► `getContentFromKVAsset(path, options)`:
          1. Resolves manifest map: `options.manifest` ?? global `__STATIC_CONTENT_MANIFEST`
          2. Maps logical filename (e.g. `assets/app.js`) -> content-hashed KV key
          3. Resolves KV binding: `options.namespace` ?? `c.env.__STATIC_CONTENT` ?? global `__STATIC_CONTENT`
          4. Fetches `await namespace.get(kvKey, { type: 'stream' })` (zero isolate buffering!)
          5. Returns `ReadableStream` directly to core `hono/serve-static`
```

Notice the package root export distinction:
- `adapters/cloudflare-workers/src/index.ts` exports the **ES-module `serveStatic`** wrapper (`serve-static-module.ts`), which reads `c.env.__STATIC_CONTENT` and requires `manifest` (omitting the legacy Service-Worker-syntax `namespace` option).
- Because Cloudflare deprecated Workers Sites KV assets in favor of **Cloudflare Static Assets**, `serveStatic` in `@hono/cloudflare-workers` is deprecated.

### Recommended Modern Setup: Cloudflare Static Assets (`wrangler.jsonc`)

For new Cloudflare Workers deployments, serve static files at the Cloudflare edge layer before invoking your Worker script, letting Hono focus strictly on dynamic API and SSR routes:

```jsonc
// wrangler.jsonc
{
  "name": "my-hono-worker",
  "main": "src/index.ts",
  "compatibility_date": "2026-01-01",
  "assets": {
    "directory": "./public",
    "binding": "ASSETS"
  }
}
```

When a route inside Hono needs programmatic fallback to static assets (for example, SPA history fallback on non-API routes), delegate directly to `c.env.ASSETS.fetch(c.req.raw)`.

---

## Deep Dive: Thin Adapter Request/Response Flows Side by Side

Comparing the exact execution path of `@hono/vercel`, `@hono/netlify`, and `@hono/service-worker` illustrates how little code a Web-Standard edge adapter needs:

```text
  @hono/vercel (`adapters/vercel/src/handler.ts`):
    export const handle = (app) => (req: Request) => app.fetch(req)
    // Zero body buffering; streaming SSE/JSX passes straight through!
    // getConnInfo reads `x-real-ip`

  @hono/netlify (`adapters/netlify/src/handler.ts`):
    export const handle = (app) => (req: Request, context: Context) =>
      app.fetch(req, { context })
    // Consistent object-shaped `c.env = { context }`
    // getConnInfo reads `c.env.context?.ip`

  @hono/service-worker (`adapters/service-worker/src/handler.ts` + `src/index.ts`):
    const defaultOptions = { fetch: globalThis.fetch.bind(globalThis) }
    export const handle = (app, opts = defaultOptions) => (evt: FetchEvent) => {
      evt.respondWith(
        (async () => {
          const res = await app.fetch(evt.request, {}, evt)
          if (res.status === 404) {
            return opts.fetch(evt.request)
          }
          return res
        })()
      )
    }
    export const fire = (app, opts) => {
      addEventListener('fetch', handle(app, opts))
    }
```

### Why Edge Adapters Stay Separate Packages

Even though `@hono/vercel`, `@hono/netlify`, and `@hono/service-worker` are each only ~10–40 lines of code:
- Each targets a different platform's ambient types (`@netlify/edge-functions`, `FetchEvent`, Vercel Edge headers) and authoritative `getConnInfo` source.
- Keeping them as standalone packages under `adapters/<platform>/` with zero cross-adapter imports prevents platform type definitions from leaking across ecosystems and lets each adapter version independently alongside platform SDK changes.

---

## Testing Edge Adapters Locally in Vitest

Because all edge adapters build on Web Standard `Request` and `Response`, every adapter behavior—including `getConnInfo`, `ExecutionContext` forwarding, and Service Worker `404` fallback—can be tested in-process without cloud emulators:

```ts
import { Hono } from 'hono'
import { handle as handleVercel, getConnInfo as getVercelConnInfo } from '@hono/vercel'
import { handle as handleNetlify, getConnInfo as getNetlifyConnInfo } from '@hono/netlify'
import { handle as handleSW } from '@hono/service-worker'

describe('edge adapter contracts', () => {
  it('reads authoritative client IP from x-real-ip in @hono/vercel', async () => {
    const app = new Hono()
    app.get('/ip', (c) => c.json(getVercelConnInfo(c).remote))

    const handler = handleVercel(app)
    const res = await handler(
      new Request('https://example.vercel.app/ip', {
        headers: { 'x-real-ip': '203.0.113.10' },
      })
    )
    expect(await res.json()).toEqual({ address: '203.0.113.10', addressType: 'IPv4' })
  })

  it('wraps Netlify context into c.env.context and reads c.env.context.ip', async () => {
    const app = new Hono()
    app.get('/ip', (c) => c.json(getNetlifyConnInfo(c).remote))

    const handler = handleNetlify(app)
    const res = await handler(
      new Request('https://example.netlify.app/ip'),
      { ip: '2001:db8::1' } as any
    )
    expect(await res.json()).toEqual({ address: '2001:db8::1', addressType: 'IPv6' })
  })

  it('falls back to opts.fetch on 404 in @hono/service-worker and passes evt as executionCtx', async () => {
    const app = new Hono()
    app.get('/api/ping', (c) => c.text('pong'))

    const fallbackFetch = async (req: Request) => new Response(`network:${new URL(req.url).pathname}`)
    const listener = handleSW(app, { fetch: fallbackFetch })

    let responded: Promise<Response> | undefined
    const fakeEvent = {
      request: new Request('https://app.local/static/logo.svg'),
      respondWith(p: Promise<Response>) {
        responded = p
      },
      waitUntil() {},
    } as unknown as FetchEvent

    listener(fakeEvent)
    const res = await responded!
    expect(await res.text()).toBe('network:/static/logo.svg')
  })
})
```

Verify any changes to an edge adapter with both unit tests and standalone `tsc`:

```sh
./node_modules/.bin/vitest run --config vitest.local.mjs adapters/cloudflare-workers/
./node_modules/.bin/tsc -p adapters/cloudflare-workers/tsconfig.json --noEmit
```

---

## Cross-Edge Runtime Feature & Operational Matrix

Teams deploying the same Hono application across multiple edge providers (for example, Cloudflare Workers in production, Vercel preview deployments, and a browser Service Worker for offline demos) should account for five subtle runtime differences:

| Capability | Cloudflare Workers | Cloudflare Pages | Vercel Edge / Functions | Netlify Edge / Functions | Browser Service Worker |
|---|---|---|---|---|---|
| **`c.executionCtx.waitUntil`** | Native (`ctx` arg to `app.fetch`) | Native (`EventContext.waitUntil`) | Use platform `waitUntil` (e.g., `@vercel/functions`) | Available via `c.env.context.waitUntil` | Native (`FetchEvent.waitUntil` via `app.fetch(evt.request, {}, evt)`) |
| **`hono/cache` (`globalThis.caches`)** | Native (`wait: false` default uses `waitUntil`) | Native (`wait: false`) | Pass-through no-op if `caches` absent | Pass-through no-op if `caches` absent | Native Cache Storage (`wait: false` uses `FetchEvent.waitUntil`) |
| **Streaming SSE / JSX (`streamSSE`)** | Full zero-copy streaming | Full zero-copy streaming | Full zero-copy streaming (`handle(app)` does not buffer) | Full zero-copy streaming (`handle(app)` does not buffer) | Full zero-copy streaming via `evt.respondWith` |
| **Environment secrets (`env(c)`)** | `c.env` bindings | `c.env` bindings | `process.env` | `Netlify.env` / `process.env` | Bundled config / `c.env` |
| **WebSockets (`upgradeWebSocket`)** | `WebSocketPair` (`Omit<WSEvents, 'onOpen'>`) | Platform native | Not applicable to stateless HTTP routes | Not applicable to stateless Edge routes | Browser client `WebSocket` |

### Keeping Shared Route Modules 100% Portable Across Edge Targets

Structure multi-target apps by isolating the 5–15 line deployment entry point from the core Hono app:

```text
src/
├── app.ts                 # Pure `new Hono<AppEnv>()` routes + middlewares (zero adapter imports!)
├── entry-workers.ts       # `export default app` (or wires `@hono/cloudflare-workers` WS/conninfo)
├── entry-vercel.ts        # `import { handle } from '@hono/vercel'; export const GET = handle(app)`
├── entry-netlify.ts       # `import { handle } from '@hono/netlify'; export default handle(app)`
└── entry-sw.ts            # `import { fire } from '@hono/service-worker'; fire(app)`
```

When a shared middleware needs client IP addresses (like `ipRestriction`), pass `getConnInfo` into a `createApp({ getConnInfo })` factory from each entry point rather than importing a specific `@hono/*` adapter inside `src/app.ts`.

---

## See Also

- [Runtime Adapters Overview](adapters.md) — Full `@hono/*` package architecture, AWS Lambda & Lambda@Edge event translation, Bun & Deno adapters
- [Writing Runtime Adapters Guide](../guides/writing-adapters.md) — Contributor handbook for authoring standalone `@hono/*` packages
- [CSS, WebSockets, ConnInfo, Handler Composition, and Content Negotiation Helpers](streaming-and-websockets.md) — `defineWebSocketHelper` (`hono/ws`) and `GetConnInfo` (`hono/conninfo`) contracts
- [Utilities and Core Internals](../utils-and-internals.md) — `HonoBase` dispatch and `Context` internals
