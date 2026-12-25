# Contributor Guide: Writing and Reviewing Runtime Adapters

Since Hono v5 (`#5499`), every runtime adapter lives as a standalone `@hono/<platform>` package inside `adapters/<platform>/` rather than inside core `src/`. This separation keeps core Hono 100% Web-Standard while letting each hosting platform—AWS Lambda, CloudFront Lambda@Edge, Cloudflare Workers/Pages, Bun, Deno, Vercel, Netlify, Service Workers, and Ant—translate its native events, filesystem readers, WebSockets, and client IP metadata at the outer boundary.

This contributor handbook covers package layout, strict isolation rules, ambient runtime type declarations, cloud-event boundary invariants (header sanitization, multi-valued `Set-Cookie`, binary and UTF-8 BOM preservation, `Content-Type` normalization), implementing standard hooks (`getConnInfo`, `upgradeWebSocket`, `serveStatic`), and standalone verification.

---

## 1. Standalone Adapter Package Anatomy

Every adapter package under `adapters/<platform>/` is independently typed, tested, and publishable:

```text
adapters/<platform>/
├── package.json         # Standalone `@hono/<platform>` manifest (peerDependency on `hono`)
├── tsconfig.json        # Independent TypeScript config checked with `--noEmit`
└── src/
    ├── index.ts         # Public entry point re-exporting platform exports
    ├── handler.ts       # Platform event / Request -> `app.fetch(...)` boundary (if needed)
    ├── handler.test.ts  # Unit tests covering edge cases (headers, cookies, binary, BOM)
    ├── conninfo.ts      # `getConnInfo: GetConnInfo` implementation (from `hono/conninfo`)
    ├── websocket.ts     # `upgradeWebSocket` via `defineWebSocketHelper` (from `hono/ws`)
    ├── serve-static.ts  # Thin wrapper over core `hono/serve-static` (if platform serves files)
    └── <runtime>.d.ts   # Local ambient declarations for runtime globals (e.g., `deno.d.ts`)
```

Only include the sub-modules relevant to your platform:
- **Native Fetch runtimes** (Cloudflare Workers, Bun, Deno) invoke `app.fetch` directly and typically omit `handler.ts`, focusing on `conninfo.ts`, `websocket.ts`, `serve-static.ts`, and `ssg.ts`.
- **Thin Fetch wrappers** (Vercel, Netlify, Cloudflare Pages, Service Worker) keep `handler.ts` to ~10–40 lines passing Web `Request` straight into `app.fetch(...)` with zero body buffering.
- **Event-driven cloud gateways** (AWS Lambda, CloudFront Lambda@Edge) translate proprietary JSON request/response envelopes in `handler.ts` (and optionally streaming wrappers like `streamHandle`).

---

## 2. Package Isolation and Ambient Runtime Types

### Four Non-Negotiable Boundary Rules

1. **Zero cross-adapter imports:** `adapters/<platform>/` MUST NEVER import from any sibling `adapters/<other>/` package (for example, never create an `adapters/shared-node.ts` helper shared by `aws-lambda` and `lambda-edge`). Every adapter package must be publishable and bundleable on its own.
2. **Promote shared platform-agnostic logic into core:** Whenever two adapters need the same pure helper (base64 encoding, MIME lookup, static path traversal validation, SSG traversal, WebSocket contract), put it in core `src/utils/`, `src/helper/`, or `src/middleware/` and import it from public `hono/*` subpaths.
3. **Confine `node:*` imports and platform globals to the adapter boundary:** Platform-specific builtins (`node:stream`, `node:fs`) and runtime globals (`Deno`, `Bun`, `WebSocketPair`, `awslambda`, `__STATIC_CONTENT`) are allowed strictly inside that platform's adapter package. Translate everything into standard Web `Request` and `Response` objects before calling `app.fetch(request, env, executionCtx)`.
4. **Declare ambient runtime globals locally (`<runtime>.d.ts`):** Hono's CI and local developers type-check adapter packages under Node.js where host globals like `Deno` or `Bun` are **not** installed globally. Follow `adapters/deno/src/deno.d.ts` by declaring the minimal structural signatures of every runtime global API your adapter calls inside a local `.d.ts` file:

```ts
// Example pattern modeled on adapters/deno/src/deno.d.ts
declare namespace MyRuntime {
  interface RemoteAddr {
    transport: 'tcp' | 'udp'
    hostname: string
    port: number
  }
  interface ServeHandlerInfo {
    remoteAddr: RemoteAddr
  }
  function open(path: string): Promise<{ readable: ReadableStream<Uint8Array>; close(): void }>
  function stat(path: string): Promise<{ isDirectory: boolean }>
}
```

Whenever you touch an adapter and invoke a new ambient platform API (for example, a new `Deno.*` or `Bun.*` method), update the adapter's local `.d.ts` file immediately and verify standalone `tsc` passes.

---

## 3. Event-Driven Translation Invariants (Incoming & Outgoing)

If your adapter converts a platform JSON event into a Web `Request` and serializes Hono's Web `Response` back into a platform payload, four boundary bugs cause the majority of real-world production incidents. Guard all four explicitly:

```text
  Incoming Cloud Event
    ├─► 1. Sanitize non-ASCII header values (`[^\x00-\x7F]`) BEFORE `new Headers()`
    ├─► 2. Decode base64 request body into `Uint8Array` when `isBase64Encoded` is true
    └─► 3. Construct Web `Request` -> `const res = await app.fetch(req, env, ctx)`
                                            │
  Outgoing Platform Payload                 ▼
    ├─► 4. Extract `Set-Cookie` separately via `res.headers.getSetCookie()`
    │       (NEVER comma-join or collapse via `Object.fromEntries(res.headers)`)
    ├─► 5. Normalize `Content-Type` via `split(';')[0].trim().toLowerCase()`
    │       and check `Content-Encoding` to classify text vs. binary
    ├─► 6. Binary / compressed -> `encodeBase64(buf)` + `isBase64Encoded: true`
    └─► 7. UTF-8 text -> `new TextDecoder('utf-8', { ignoreBOM: true }).decode(buf)`
            (preserves leading `\uFEFF` UTF-8 BOM byte-for-byte!)
```

### Invariant 1: Sanitize Non-ASCII Incoming Headers

Cloud load balancers and proxies sometimes forward raw incoming headers containing bytes above `0x7F` (e.g., unencoded UTF-8 in `Referer`, `User-Agent`, or custom headers). The Fetch specification requires `Headers.append()` and `new Headers()` to throw a synchronous `TypeError` on any code point outside `0x00–0x7F`—which would crash the request before `app.fetch` or `app.onError` ever runs.

Strip non-ASCII characters before constructing `Headers`:

```ts
const sanitizeHeaderValue = (value: string): string =>
  value.replace(/[^\x00-\x7F]/g, '')

const headers = new Headers()
for (const [key, rawVal] of Object.entries(event.headers ?? {})) {
  if (rawVal === undefined) continue
  headers.append(key, sanitizeHeaderValue(rawVal))
}
```

### Invariant 2: Extract Multi-Valued `Set-Cookie` Separately

`Set-Cookie` values routinely contain internal commas (for example, `Expires=Wed, 21 Oct 2026 07:28:00 GMT`). Converting `res.headers` with `Object.fromEntries(res.headers)` or comma-joining `Set-Cookie` silently drops or corrupts cookies in browsers.

Always read cookies via `res.headers.getSetCookie()`, skip `'set-cookie'` when building single-value header maps, and map the cookie array into the platform's dedicated multi-cookie field (`cookies: string[]`, `multiValueHeaders['set-cookie']`, or array-of-objects header entries).

### Invariant 3: Normalize `Content-Type` Case-Insensitively Without Parameters

HTTP media types and parameters are case-insensitive (`Text/CSV; charset=UTF-8`, `Application/JSON; charset=utf-8`). Always normalize before classifying text vs. binary payloads:

```ts
const getMediaType = (contentType: string | null): string =>
  contentType ? contentType.split(';')[0].trim().toLowerCase() : ''

const isBinaryResponse = (headers: Headers): boolean => {
  if (headers.get('content-encoding')) {
    return true // gzip / br / deflate bytes must NEVER be UTF-8 decoded!
  }
  const mediaType = getMediaType(headers.get('content-type'))
  if (!mediaType) return false
  return !(
    mediaType.startsWith('text/') ||
    mediaType === 'application/json' ||
    mediaType.endsWith('+json') ||
    mediaType === 'application/xml' ||
    mediaType.endsWith('+xml') ||
    mediaType === 'application/javascript'
  )
}
```

### Invariant 4: Preserve Both Binary Bytes and Leading UTF-8 BOMs

Two subtle body-encoding mistakes break real downloads (such as Excel-compatible UTF-8 CSV exports and gzipped JSON):

- **Binary / compressed bodies:** Read `await res.arrayBuffer()`, encode with `encodeBase64` from `hono/utils/encode`, and set the platform's binary flag (`isBase64Encoded: true` / `bodyEncoding: 'base64'`). Never pass compressed or binary bytes through `res.text()`.
- **UTF-8 text with leading BOM (`\uFEFF`, bytes `EF BB BF`):** JavaScript's default `new TextDecoder('utf-8')` sets `{ ignoreBOM: false }`, which **silently strips** any leading UTF-8 BOM! Always decode text payloads with **`new TextDecoder('utf-8', { ignoreBOM: true })`** (reuse a module-level decoder instance for performance):

```ts
import { encodeBase64 } from 'hono/utils/encode'

const utf8Decoder = new TextDecoder('utf-8', { ignoreBOM: true })

export const serializeBody = async (
  res: Response
): Promise<{ body: string; isBase64Encoded: boolean }> => {
  const buf = await res.arrayBuffer()
  if (isBinaryResponse(res.headers)) {
    return {
      body: encodeBase64(buf),
      isBase64Encoded: true,
    }
  }
  return {
    body: utf8Decoder.decode(buf),
    isBase64Encoded: false,
  }
}
```

---

## 4. Implementing Standard Platform Hooks

Whenever a runtime supports client IP lookup, WebSockets, or static file serving, implement Hono's core contracts rather than inventing platform-specific APIs:

### A. `getConnInfo` (`src/conninfo.ts`)

Import `GetConnInfo` and `AddressType` from `hono/conninfo` (type-only; erases completely at runtime) and read **only** your platform's authoritative connection source—never fallback to client-spoofable `X-Forwarded-For`:

```ts
import type { AddressType, GetConnInfo } from 'hono/conninfo'

const detectAddressType = (address?: string): AddressType | undefined => {
  if (!address) return undefined
  return address.includes(':') ? 'IPv6' : 'IPv4'
}

export const getConnInfo: GetConnInfo = (c) => {
  const address = c.req.header('x-platform-client-ip')
  return {
    remote: {
      address,
      addressType: detectAddressType(address),
    },
  }
}
```

### B. `upgradeWebSocket` (`src/websocket.ts`)

Build on `defineWebSocketHelper`, `WSContext`, and `createWSMessageEvent` from `hono/ws`. This automatically gives your adapter **both** middleware mode (falling through to `await next()` when the adapter returns `void`) and imperative mode (throwing `Error('Failed to upgrade WebSocket')` when the adapter declines upgrade), while keeping public types completely free of DOM-only globals (`WebSocketEventMap`, `Window`):

```ts
import { createWSMessageEvent, defineWebSocketHelper, WSContext } from 'hono/ws'

export const upgradeWebSocket = defineWebSocketHelper(async (c, events) => {
  if (c.req.header('upgrade')?.toLowerCase() !== 'websocket') {
    return // middleware mode falls through to next(); imperative mode throws
  }

  const { socket, response } = upgradeNativeSocket(c.req.raw)
  const wsContext = new WSContext({
    send: (source) => socket.send(source),
    close: (code, reason) => socket.close(code, reason),
    raw: socket,
    readyState: socket.readyState,
  })

  socket.addEventListener('open', (evt) => events.onOpen?.(evt, wsContext))
  socket.addEventListener('message', (evt) =>
    events.onMessage?.(createWSMessageEvent(evt.data), wsContext)
  )
  socket.addEventListener('close', (evt) => events.onClose?.(evt, wsContext))
  socket.addEventListener('error', (evt) => events.onError?.(evt, wsContext))

  return response
})
```

Note: If a platform cannot fire a particular lifecycle event (like Cloudflare Workers omitting `open` after `server.accept()`), omit that event key from your exported `UpgradeWebSocket` type (`Omit<WSEvents<WebSocket>, 'onOpen'>`) so users get compile-time feedback.

### C. `serveStatic` (`src/serve-static.ts`)

Never reimplement path traversal rejection (`..`, `%` double-encoding, backslashes), MIME lookup, or `.br`/`.zst`/`.gz` precompressed sidecar negotiation inside an adapter. Wrap core `serveStatic` from `hono/serve-static` and supply only the platform's `getContent`, `isDir`, and OS-specific `join` callbacks:

```ts
import { serveStatic as baseServeStatic } from 'hono/serve-static'
import type { ServeStaticOptions } from 'hono/serve-static'
import type { Env, MiddlewareHandler } from 'hono'

export const serveStatic = <E extends Env = Env>(
  options: ServeStaticOptions<E>
): MiddlewareHandler<E> => {
  return baseServeStatic({
    ...options,
    getContent: async (path, c) => readPlatformStream(path, c),
    isDir: async (path) => isPlatformDirectory(path),
    join: platformJoin, // supply OS-aware join if Windows paths are supported
  })
}
```

---

## 5. Adapter Verification Workflow and PR Checklist

Every adapter change MUST pass both its colocated Vitest suite and standalone TypeScript compilation against the adapter's own `tsconfig.json` (which catches missing local ambient declarations in `<runtime>.d.ts` and accidental cross-adapter imports):

```sh
# 1. Run adapter unit tests
./node_modules/.bin/vitest run --config vitest.local.mjs adapters/<platform>/

# 2. Type-check the standalone adapter package independently
./node_modules/.bin/tsc -p adapters/<platform>/tsconfig.json --noEmit

# 3. If core utilities/helpers were also touched, type-check core
./node_modules/.bin/tsc -p tsconfig.json --noEmit --skipLibCheck
```

### Mandatory Edge-Case Test Matrix for Event-Driven Adapters

Ensure `adapters/<platform>/src/handler.test.ts` explicitly verifies every item below:

| Test Case | Assertion |
|---|---|
| **Non-ASCII incoming headers** (e.g., `'café-東京'`) | Sanitized before `new Headers()`; request reaches `app.fetch` without throwing `TypeError` |
| **Multiple `Set-Cookie` headers** (including `Expires=Wed, 21 Oct ...` commas) | Preserved as distinct array entries via `getSetCookie()`, never comma-joined |
| **Mixed-case `Content-Type` with parameters** (`Text/CSV; charset=UTF-8`, `Application/JSON; charset=utf-8`) | Normalized via `split(';')[0].trim().toLowerCase()` and classified accurately |
| **UTF-8 text starting with BOM (`\uFEFF`)** | Leading `\uFEFF` preserved byte-for-byte via `TextDecoder('utf-8', { ignoreBOM: true })` |
| **Binary & `Content-Encoding: gzip` responses** | Encoded via `encodeBase64` with binary flag enabled (`isBase64Encoded: true`), never UTF-8 decoded |
| **Bodiless `204` / `304` and `HEAD` responses** | Handled cleanly without body decode errors |
| **`getConnInfo` missing IP** | Returns `{ remote: { address: undefined } }` cleanly without throwing |

### Final Adapter PR Checklist

- [ ] Zero imports from any sibling `adapters/<other>/` package.
- [ ] Platform `node:*` imports and runtime globals stay strictly inside `adapters/<platform>/`.
- [ ] Shared platform-agnostic logic promoted to core `src/utils/`, `src/helper/`, or `src/middleware/`.
- [ ] All newly referenced ambient runtime globals declared in the adapter's local `.d.ts` file (e.g., `adapters/deno/src/deno.d.ts`).
- [ ] Event-driven adapters sanitize non-ASCII incoming headers, preserve multiple `Set-Cookie` headers via `getSetCookie()`, normalize `Content-Type` case-insensitively without parameters, base64-encode binary/compressed payloads, and preserve leading UTF-8 BOMs (`ignoreBOM: true`).
- [ ] `getConnInfo` conforms to `hono/conninfo` using only the platform's authoritative IP source; `upgradeWebSocket` builds on `defineWebSocketHelper` (`hono/ws`) with DOM-free types; `serveStatic` delegates HTTP/path security to core `hono/serve-static`.
- [ ] Both `vitest` and standalone `tsc -p adapters/<platform>/tsconfig.json --noEmit` pass cleanly.

---

## 6. Reference Implementations: Thin Edge vs. Event-Driven Adapter

Comparing a minimal thin Fetch adapter with a complete event-driven gateway adapter highlights how the boundary rules apply in practice.

### Reference A: Minimal Thin Fetch Adapter (`adapters/<edge>/src/handler.ts`)

When the target platform already supplies a Web Standard `Request` and accepts a Web Standard `Response`, keep `handler.ts` zero-copy and minimal:

```ts
import type { Hono } from 'hono'

export type PlatformContext = {
  clientIp?: string
  waitUntil?: (promise: Promise<unknown>) => void
}

export const handle = (app: Hono<any, any, any>) => {
  return (req: Request, context?: PlatformContext): Response | Promise<Response> => {
    // Wrap platform context inside `{ context }` so `c.env` stays object-shaped,
    // and forward `waitUntil`-capable executionCtx when present.
    const executionCtx = context?.waitUntil
      ? ({ waitUntil: context.waitUntil, passThroughOnException() {} } as ExecutionContext)
      : undefined
    return app.fetch(req, { context }, executionCtx)
  }
}
```

### Reference B: Event-Driven Cloud Gateway Adapter (`adapters/<gateway>/src/handler.ts`)

When the platform delivers a JSON event object and expects a JSON response object back, apply all four boundary invariants systematically:

```ts
import type { Hono } from 'hono'
import { decodeBase64, encodeBase64 } from 'hono/utils/encode'

export type GatewayEvent = {
  httpMethod: string
  rawPath: string
  rawQueryString?: string
  headers?: Record<string, string | undefined>
  body?: string
  isBase64Encoded?: boolean
}

export type GatewayResponse = {
  statusCode: number
  headers: Record<string, string>
  cookies: string[]
  body: string
  isBase64Encoded: boolean
}

const utf8Decoder = new TextDecoder('utf-8', { ignoreBOM: true })

const sanitizeHeaderValue = (value: string): string =>
  value.replace(/[^\x00-\x7F]/g, '')

const isBinaryPayload = (headers: Headers): boolean => {
  if (headers.get('content-encoding')) {
    return true
  }
  const mediaType = headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? ''
  if (!mediaType) {
    return false
  }
  return !(
    mediaType.startsWith('text/') ||
    mediaType === 'application/json' ||
    mediaType.endsWith('+json') ||
    mediaType === 'application/xml' ||
    mediaType.endsWith('+xml') ||
    mediaType === 'application/javascript'
  )
}

export const handle = (app: Hono<any, any, any>) => {
  return async (event: GatewayEvent): Promise<GatewayResponse> => {
    const reqHeaders = new Headers()
    for (const [k, v] of Object.entries(event.headers ?? {})) {
      if (v !== undefined) {
        reqHeaders.append(k, sanitizeHeaderValue(v))
      }
    }

    const host = reqHeaders.get('host') ?? 'localhost'
    const qs = event.rawQueryString ? `?${event.rawQueryString}` : ''
    const url = `https://${host}${event.rawPath}${qs}`

    const method = event.httpMethod.toUpperCase()
    const hasBody = method !== 'GET' && method !== 'HEAD' && event.body !== undefined
    const reqBody = hasBody
      ? event.isBase64Encoded
        ? decodeBase64(event.body!)
        : event.body
      : undefined

    const req = new Request(url, {
      method,
      headers: reqHeaders,
      body: reqBody,
    })

    const res = await app.fetch(req, { event })

    const outHeaders: Record<string, string> = {}
    res.headers.forEach((value, key) => {
      if (key.toLowerCase() !== 'set-cookie') {
        outHeaders[key] = value
      }
    })
    const cookies = res.headers.getSetCookie()

    const buf = await res.arrayBuffer()
    const binary = isBinaryPayload(res.headers)

    return {
      statusCode: res.status,
      headers: outHeaders,
      cookies,
      body: binary ? encodeBase64(buf) : utf8Decoder.decode(buf),
      isBase64Encoded: binary,
    }
  }
}
```

### Reference Test Suite (`adapters/<gateway>/src/handler.test.ts`)

```ts
import { Hono } from 'hono'
import { handle } from './handler'

describe('gateway adapter boundary invariants', () => {
  it('sanitizes non-ASCII headers, keeps Set-Cookie separate, and preserves UTF-8 BOM + binary', async () => {
    const app = new Hono()

    app.get('/report.csv', (c) => {
      c.header('Set-Cookie', 'sid=1; Expires=Wed, 21 Oct 2026 07:28:00 GMT; Path=/', { append: true })
      c.header('Set-Cookie', 'lang=ja; Path=/', { append: true })
      return c.text('\uFEFFid,name\n1,Ada', 200, {
        'Content-Type': 'Text/CSV; charset=UTF-8',
      })
    })

    app.get('/pixel.png', () => {
      const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
      return new Response(pngBytes, {
        headers: { 'Content-Type': 'Image/PNG' },
      })
    })

    const handler = handle(app)

    const csvRes = await handler({
      httpMethod: 'GET',
      rawPath: '/report.csv',
      headers: { 'x-client': 'café-東京' },
    })
    expect(csvRes.statusCode).toBe(200)
    expect(csvRes.cookies).toHaveLength(2)
    expect(csvRes.isBase64Encoded).toBe(false)
    expect(csvRes.body.startsWith('\uFEFFid,name')).toBe(true)

    const pngRes = await handler({
      httpMethod: 'GET',
      rawPath: '/pixel.png',
    })
    expect(pngRes.statusCode).toBe(200)
    expect(pngRes.isBase64Encoded).toBe(true)
  })
})
```

---

## See Also

- [Runtime Adapters Overview](../subsystems/adapters.md) — AWS Lambda, Lambda@Edge, Bun, and Deno adapter reference
- [Edge and Service Worker Adapters](../subsystems/edge-adapters.md) — Cloudflare Workers/Pages, Vercel, Netlify, and Service Worker wrappers
- [Utilities and Core Internals](../utils-and-internals.md) — Core `src/utils/encode.ts`, `src/utils/mime.ts`, and `src/utils/filepath.ts`
- [Security Engineering Guide](../security.md) — Media-type normalization, header hygiene, and boundary threat model
- [Testing, Debugging, and Verification Guide](../testing.md) — Local Vitest and `tsc` verification recipes
