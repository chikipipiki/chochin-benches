# Contributor Guide: Writing and Reviewing Built-In Middlewares

Every built-in middleware in Hono—from `hono/cors` and `hono/etag` to `hono/jwt` and `hono/secure-headers`—ships as an independent, zero-dependency, tree-shakable ESM subpath under `src/middleware/<name>/`. Because middlewares wrap user applications across Cloudflare Workers, Deno, Bun, AWS Lambda, Vercel, Netlify, and Node.js, a small oversight in option handling, header mutation, stream cleanup, or `.d.ts` augmentation quickly ripples across downstream monorepos.

This handbook walks step by step through authoring, testing, packaging, and reviewing a built-in middleware in `src/middleware/<name>/`.

---

## 1. Directory Layout, Subpath Exports, and Isolation

### File Layout and `@module` Header

Place every built-in middleware in its own folder under `src/middleware/<name>/`:

```text
src/middleware/<name>/
├── index.ts       # Public factory export + leading /** @module ... */ JSDoc block
├── index.test.ts  # Colocated Vitest unit & integration tests
└── ...            # Optional internal helper modules (never exported directly unless listed)
```

Start `src/middleware/<name>/index.ts` with a leading `@module` JSDoc comment so `vp pack`, JSR documentation, and `publint` recognize the module cleanly:

```ts
/**
 * @module
 * Rate-Hint Middleware for Hono.
 */
```

### Package Manifest Entries (ESM-Only)

When introducing a brand-new built-in middleware subpath, update **both** manifests synchronously:

1. **`package.json` `exports`:** Add an ESM-only entry with `"types"` listed **before** `"default"`:
   ```json
   "./my-middleware": {
     "types": "./dist/types/middleware/my-middleware/index.d.ts",
     "default": "./dist/middleware/my-middleware/index.js"
   }
   ```
   - Never add `"require"` conditions or `./dist/cjs/...` paths (dropped in v5).
   - Never add `typesVersions` (removed in v5).
   - Never add runtime `dependencies` to `package.json`.
2. **`jsr.json` `exports`:** Mirror the subpath pointing directly to the TypeScript source file:
   ```json
   "./my-middleware": "./src/middleware/my-middleware/index.ts"
   ```

### Strict Isolation Boundaries

Verify every `import` statement inside `src/middleware/<name>/` against three hard rules:

1. **Zero sibling middleware imports:** Never import from `../<other-middleware>/`. Sibling imports entangle tree-shaking graphs and inflate bundles for users who only import one subpath. If two middlewares need shared logic, promote it downward into `src/utils/` (stateless primitives) or `src/helper/` first.
2. **Web Standards only (zero `node:*` imports):** Use Web Standard `Request`, `Response`, `Headers`, `ReadableStream`, `CompressionStream`, `crypto.subtle`, and `crypto.getRandomValues`. Never import `node:crypto`, `node:fs`, `node:zlib`, or `node:buffer`—nor write conditional dynamic `import('node:...')` shims. (`src/middleware/context-storage/` is the sole permitted `node:async_hooks` boundary in all of `src/`.)
3. **Never read `process.env` directly:** Read runtime environment variables exclusively via `env(c)` and detect runtimes via `getRuntimeKey()` from `../../helper/adapter`.

---

## 2. Factory Design: Naming, Startup Validation, and Immutability

Every middleware factory in `src/middleware/<name>/index.ts` follows four structural conventions:

1. **Validate required options synchronously at factory creation:** If required configuration (such as a secret, token, `maxSize`, or invalid `vary: '*'`) is missing or malformed, throw a plain `Error` immediately inside the factory function so misconfiguration fails fast at application boot—not on the first production request.
2. **Never mutate the caller's `options` object:** Build defaults into a new local object (`const opts = { ...defaults, ...options }`) or destructured `const` bindings. Mutating `options.foo = ...` crashes on `Object.freeze(config)` and silently corrupts option objects shared across multiple routes.
3. **Pre-compute static work at setup time:** Follow `cors()` (pre-compiling origin matchers) and `secureHeaders()` (pre-computing static header tuples and kebab-cased `Permissions-Policy` strings) by hoisting invariant regexes, header lists, and option normalization outside the per-request closure.
4. **Return a named `async function <name>(c, next)`:** Returning a named function typed as `MiddlewareHandler` rather than an anonymous arrow function ensures `inspectRoutes(app)`, `showRoutes(app)`, and production stack traces display the middleware's name clearly.

```ts
/**
 * @module
 * Cache-Hint Middleware for Hono.
 */
import type { MiddlewareHandler } from '../../types'

export type CacheHintOptions = {
  maxAge?: number
  headerName?: string
  varyBy?: string[]
}

const defaults: Required<CacheHintOptions> = {
  maxAge: 60,
  headerName: 'X-Cache-Hint',
  varyBy: [],
}

export const cacheHint = (options?: CacheHintOptions): MiddlewareHandler => {
  const opts = {
    ...defaults,
    ...options,
  } satisfies Required<CacheHintOptions>

  if (!Number.isFinite(opts.maxAge) || opts.maxAge < 0) {
    throw new Error('cacheHint: maxAge must be a non-negative number')
  }
  if (opts.varyBy.includes('*')) {
    throw new Error('cacheHint: varyBy cannot include "*"')
  }

  // Pre-compute static values once at middleware initialization
  const hintValue = `max-age=${Math.floor(opts.maxAge)}`
  const varyHeaders = [...opts.varyBy]

  return async function cacheHint(c, next) {
    await next()

    if (!c.res.ok || c.res.status === 204 || c.res.status === 304) {
      return
    }

    c.header(opts.headerName, hintValue)
    for (const h of varyHeaders) {
      c.header('Vary', h, { append: true })
    }
  }
}
```

---

## 3. Fatal Rejections (`HTTPException`) and Security Primitives

### Always Throw `HTTPException` for Request Rejections

When a middleware rejects a request (`400`, `401`, `403`, `413`, `429`, `503`, `504`), **always** throw `new HTTPException(status, options)` imported from `../../http-exception`:

- Returning `c.text('Forbidden', 403)` directly bypasses `app.onError(err, c)`, breaking centralized audit logging and custom JSON error formatting.
- Throwing a plain `new Error(...)` causes `app.onError` to treat the rejection as an unexpected `500 Internal Server Error`.
- When attaching custom headers (`WWW-Authenticate`, `Retry-After`) or a custom body, build a `Response` and pass `{ res }`:

```ts
import { HTTPException } from '../../http-exception'

const escapeQuotedString = (val: string) => val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')

const unauthorized = (realm: string): never => {
  const res = new Response('Unauthorized', {
    status: 401,
    headers: {
      'WWW-Authenticate': `Bearer realm="${escapeQuotedString(realm)}"`,
    },
  })
  throw new HTTPException(401, { res })
}
```

### Secret Comparison and Media-Type Inspection

- **Comparing secrets/tokens/HMACs:** Always use `await timingSafeEqual(a, b)` from `../../utils/buffer`—never `===` or `node:crypto`. When comparing multiple secret fields (such as username and password), run all comparisons concurrently via `await Promise.all([...])` before combining booleans so short-circuit `&&` cannot leak which field failed.
- **Inspecting `Content-Type`:** Always strip parameters and normalize case-insensitively before matching:
  ```ts
  const mediaType = c.req.header('content-type')?.split(';')[0].trim().toLowerCase()
  ```
  Never use case-sensitive checks or loose `startsWith('multipart/form-data')` comparisons.
- **Dynamic `RegExp` inputs:** Escape metacharacters (`str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')`) whenever building a `RegExp` from user or config strings, and prefer linear `indexOf`/`charCodeAt` scans over backtracking regexes.

---

## 4. Post-Response Middlewares: `Vary`, `HEAD`, `204`/`304`, and Streams

Middlewares that modify headers or transform `c.res` after `await next()` interact directly with `compose()`, `Context`, and Web Streams. Six rules prevent the most common production regressions:

### Rule 1: Replace `c.res` by Assignment, Never by `return`

Once `await next()` finishes, `c.finalized` is already `true`. `compose()` ignores a `Response` returned from a middleware when `c.finalized === true` (unless an error occurred). Always assign `c.res = newResponse` directly.

### Rule 2: Append `Vary`, Never Overwrite

Calling `c.header('Vary', 'Origin')` or `c.res.headers.set('Vary', ...)` wipes out `Vary` values emitted by sibling middlewares (`compress`, `cors`, `language`, route handlers), causing CDN cache poisoning. Always append after `await next()` (or on early-return preflights):

```ts
c.header('Vary', 'Accept-Encoding', { append: true })
// or on a cloned Headers object:
headers.append('Vary', 'Accept-Encoding')
```

Also note that `c.header(...)` automatically clones an immutable `this.#res` (when `!bodyUsed`) before mutating headers—prefer `c.header(...)` over mutating `c.res.headers` directly when the downstream route may have returned an immutable `fetch()` response.

### Rule 3: Guard Non-`ok`, `204`, `304`, and `206` Statuses

Never construct a `204 No Content` or `304 Not Modified` `Response` with a non-null body (throws `TypeError` in the Fetch API). Skip non-`ok` responses (`!c.res.ok`) and bodiless statuses unless your middleware specifically handles them; for body transforms like compression, also skip `206 Partial Content`.

### Rule 4: Preserve Headers Symmetrically on `HEAD` Without a Body

`HonoBase` dispatches `HEAD` through `GET` routes and strips the body. Post-response middlewares must compute and attach the exact same headers (`ETag`, `Content-Encoding`, `Vary`, security headers) on `HEAD` while leaving the body `null` (and avoiding unnecessary streaming body compression on `HEAD`).

### Rule 5: Clone Before Inspecting; Cancel Discarded Streams

If your middleware reads the body to decide whether to transform it (such as `etag` hashing a stream or `cache` storing a copy), read from `c.res.clone()` so the original stream stays unlocked if you keep it. Whenever you **replace** `c.res` with a new response (for example, turning `200` into `304 Not Modified` or wrapping a rewritten body), cancel the discarded body stream first:

```ts
await c.res.body?.cancel()
```

Canceling discarded streams immediately releases sockets and memory buffers in Cloudflare Workers, Deno, Bun, and Node `undici`.

### Rule 6: Retain RFC 9110 Headers on `304 Not Modified`

Any conditional middleware converting a response to `304 Not Modified` MUST preserve the RFC 9110 `RETAINED_304_HEADERS` set: `cache-control`, `content-location`, `date`, `etag`, `expires`, and `vary`.

---

## 5. Module Augmentation (`declare module`) and `.d.ts` Verification

When a middleware populates a well-known variable via `c.set('myVar', value)` (like `jwtPayload` in `hono/jwt`, `requestId` in `hono/request-id`, or `secureHeadersNonce` in `hono/secure-headers`), augment `ContextVariableMap` so `c.get('myVar')` is strongly typed automatically.

### The Bare Specifier Invariant (Deno + NodeNext Compatibility)

Hono must pass **both** Deno direct-source type-checking (`deno check src/...`) and Node TypeScript `moduleResolution: "NodeNext"` against emitted `./dist/types/**/*.d.ts`:

- **Inside `src/middleware/<name>/index.ts`, ALWAYS write a bare extensionless relative specifier:**
  ```ts
  declare module '../..' {
    interface ContextVariableMap {
      cacheHintApplied: boolean
    }
  }
  ```
  *(Or `declare module '../../context'` if augmenting `src/context.ts` directly.)*
- **NEVER write `declare module '../../index.js'` or `'../../context.js'` in `src/`:** Deno fails immediately with `TS2664` because `.js` files do not exist inside `src/`.
- **Automatic `.d.ts` rewriting:** During declaration emit, `addExtensionToModuleAugmentationInDts` in `build/dts-plugins.ts` rewrites `'../..'` → `'../../index.js'` and `'../../context'` → `'../../context.js'` in `./dist/types/...`.

### Mandatory Fixture Test in `build/declaration-emit.test.ts`

Whenever you add or change a `declare module` augmentation in `src/middleware/**`:

1. Verify `addExtensionToModuleAugmentationInDts` in `build/dts-plugins.ts` covers your relative specifier pattern.
2. Add a consumer fixture under `build/fixtures/` importing `Hono` and your middleware under strict `moduleResolution: "NodeNext"`, asserting that `c.get('<varName>')` resolves to your augmented type (not `unknown`).
3. Run the declaration-emit test suite locally:
   ```sh
   ./node_modules/.bin/vitest run --config vitest.local.mjs build/declaration-emit.test.ts
   ```

---

## 6. Testing Strategy and PR Review Checklist

Write colocated tests in `src/middleware/<name>/index.test.ts` using `app.request(...)` covering both happy paths and adversarial edge cases:

```ts
import { Hono } from '../../hono'
import { HTTPException } from '../../http-exception'
import { cacheHint } from './index'

describe('cacheHint middleware', () => {
  it('validates options synchronously and never mutates frozen configs', () => {
    expect(() => cacheHint({ maxAge: -1 })).toThrow()
    expect(() => cacheHint({ varyBy: ['*'] })).toThrow()

    const frozen = Object.freeze({ maxAge: 120, varyBy: ['Accept-Language'] })
    expect(() => cacheHint(frozen)).not.toThrow()
  })

  it('appends Vary without clobbering downstream Vary and preserves HEAD/204', async () => {
    const app = new Hono()
    app.use('*', cacheHint({ maxAge: 60, varyBy: ['Accept-Language'] }))
    app.get('/doc', (c) => {
      c.header('Vary', 'Accept-Encoding', { append: true })
      return c.text('hello')
    })
    app.get('/empty', (c) => c.body(null, 204))

    const res = await app.request('/doc')
    expect(res.headers.get('X-Cache-Hint')).toBe('max-age=60')
    expect(res.headers.get('Vary')).toContain('Accept-Encoding')
    expect(res.headers.get('Vary')).toContain('Accept-Language')

    const headRes = await app.request('/doc', { method: 'HEAD' })
    expect(headRes.headers.get('X-Cache-Hint')).toBe('max-age=60')
    expect(await headRes.text()).toBe('')

    const emptyRes = await app.request('/empty')
    expect(emptyRes.status).toBe(204)
    expect(emptyRes.headers.get('X-Cache-Hint')).toBeNull()
  })
})
```

### Verification Commands

Run all three checks from the repository root before opening a PR:

```sh
./node_modules/.bin/vitest run --config vitest.local.mjs src/middleware/<name>/
./node_modules/.bin/tsc -p tsconfig.json --noEmit --skipLibCheck
./node_modules/.bin/vitest run --config vitest.local.mjs build/declaration-emit.test.ts
```

### Final Middleware PR Checklist

- [ ] Placed at `src/middleware/<name>/index.ts` with a leading `/** @module ... */` JSDoc block.
- [ ] Zero imports from sibling `src/middleware/<other>/` directories, zero `node:*` imports, and zero `process.env` reads.
- [ ] Factory validates required/invalid options synchronously (`Error`), never mutates caller `options` (tested with `Object.freeze`), and returns a named `async function <name>(c, next)`.
- [ ] All fatal request rejections throw `HTTPException` (`src/http-exception.ts`) and are verified to reach `app.onError`.
- [ ] Secrets compared via `await timingSafeEqual` (and `Promise.all` for multiple fields); `WWW-Authenticate` challenge values escaped.
- [ ] Header-varying middlewares append `Vary` (`{ append: true }`) after `await next()` without overwriting existing values.
- [ ] Post-response middlewares guard `!c.res.ok`, `204`, `304` (`RETAINED_304_HEADERS`), preserve `HEAD` headers with `null` body, clone before reading, cancel discarded streams (`await c.res.body?.cancel()`), and assign `c.res = ...` directly.
- [ ] `Content-Type` comparisons normalize via `.split(';')[0].trim().toLowerCase()`.
- [ ] Any `declare module` augmentation uses a bare relative specifier (`'../..'` or `'../../context'`) and has a fixture test in `build/declaration-emit.test.ts`.
- [ ] New public subpaths added as ESM-only (`types` before `default`) in `package.json` `exports` and mirrored in `jsr.json`.

---

## 7. Complete End-to-End Walkthrough: Post-Response Middleware With Augmentation

Putting every rule together—`@module` header, zero sibling imports, synchronous startup validation, non-mutating defaults, named factory handler, `HEAD` / `204` / `304` guards, stream cloning and cancellation, `Vary` appending, direct `c.res = ...` replacement, case-insensitive `Content-Type` normalization, and bare `declare module '../..'` augmentation—looks like this:

```ts
/**
 * @module
 * Digest-Header Middleware for Hono.
 */
import type { MiddlewareHandler } from '../../types'
import { HTTPException } from '../../http-exception'

export type DigestHeaderOptions = {
  algorithm?: 'SHA-256' | 'SHA-384' | 'SHA-512'
  maxBodySize?: number
}

const defaults: Required<DigestHeaderOptions> = {
  algorithm: 'SHA-256',
  maxBodySize: 1024 * 1024, // 1 MiB
}

declare module '../..' {
  interface ContextVariableMap {
    responseDigest?: string
  }
}

export const digestHeader = (options?: DigestHeaderOptions): MiddlewareHandler => {
  const opts = {
    ...defaults,
    ...options,
  } satisfies Required<DigestHeaderOptions>

  if (!Number.isInteger(opts.maxBodySize) || opts.maxBodySize <= 0) {
    throw new Error('digestHeader: maxBodySize must be a positive integer')
  }

  return async function digestHeader(c, next) {
    await next()

    // Guard non-ok, bodiless statuses, and runtimes without Web Crypto
    if (!c.res.ok || c.res.status === 204 || c.res.status === 304 || !crypto?.subtle) {
      return
    }

    // Normalize media type case-insensitively without parameters
    const mediaType = c.res.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (!mediaType || (!mediaType.startsWith('text/') && mediaType !== 'application/json')) {
      return
    }

    // Clone before inspecting so original stream stays usable if we bail out
    const cloned = c.res.clone()
    const buf = await cloned.arrayBuffer()
    if (buf.byteLength > opts.maxBodySize) {
      return
    }

    const digestBuf = await crypto.subtle.digest(opts.algorithm, buf)
    const hex = Array.from(new Uint8Array(digestBuf), (b) => b.toString(16).padStart(2, '0')).join('')
    const headerVal = `${opts.algorithm.toLowerCase()}=${hex}`
    c.set('responseDigest', headerVal)

    // Preserve HEAD symmetrically with null body and cancel discarded stream when replacing c.res
    const headers = new Headers(c.res.headers)
    headers.set('Content-Digest', headerVal)
    headers.append('Vary', 'Accept-Encoding')

    if (c.req.method === 'HEAD') {
      await c.res.body?.cancel()
      c.res = new Response(null, {
        status: c.res.status,
        statusText: c.res.statusText,
        headers,
      })
      return
    }

    // Assign c.res directly (returning a Response after `await next()` is ignored when finalized)
    c.header('Content-Digest', headerVal)
    c.header('Vary', 'Accept-Encoding', { append: true })
  }
}
```

### Matching Declaration-Emit Consumer Fixture (`build/fixtures/`)

Because `digestHeader` declares `declare module '../..'`, add a `NodeNext` fixture under `build/fixtures/` verified by `build/declaration-emit.test.ts`:

```ts
// build/fixtures/digest-header-augmentation.ts
import { Hono } from 'hono'
import { digestHeader } from 'hono/digest-header'

const app = new Hono()
app.use('*', digestHeader())
app.get('/check', (c) => {
  // Verifies `addExtensionToModuleAugmentationInDts` rewrote '../..' -> '../../index.js'
  // so `responseDigest` resolves to `string | undefined` (not `unknown`) under NodeNext!
  const digest: string | undefined = c.get('responseDigest')
  return c.json({ digest })
})
```

### Common Middleware Review Pitfalls at a Glance

| Review Finding | Why It Fails in Production / CI | Required Fix |
|---|---|---|
| `options.foo ??= 'default'` | Mutates caller's object; crashes on `Object.freeze()` | Clone into a local `opts = { ...defaults, ...options }` |
| `return async (c, next) => { ... }` | Anonymous function hides name in `inspectRoutes(app)` and stack traces | Return `async function myMiddleware(c, next)` |
| `return c.text('Unauthorized', 401)` | Bypasses `app.onError` audit logging and JSON error formatters | `throw new HTTPException(401, { res })` |
| `if (token === expected)` | Timing side channel leaks prefix bytes and length | `await timingSafeEqual(token, expected)` (and `Promise.all` for multiple fields) |
| `c.header('Vary', 'Origin')` | Overwrites downstream `Vary: Accept-Encoding` | `c.header('Vary', 'Origin', { append: true })` |
| `await c.res.text()` without `clone()` | Permanently locks `c.res.body` if middleware decides to pass through | Read `c.res.clone()` and `await c.res.body?.cancel()` when replacing `c.res` |
| `return new Response(...)` after `await next()` | Ignored by `compose()` because `c.finalized === true` | Assign `c.res = new Response(...)` directly |
| `declare module '../../index.js'` in `src/` | Fails Deno `deno check` with `TS2664` | Use bare `declare module '../..'` in `src/` and verify via `build/declaration-emit.test.ts` |

---

### Inspecting Middleware Registration and Manifest Diffs Before Opening a PR

Before finalizing a new built-in middleware under `src/middleware/<name>/`, run two quick sanity checks alongside Vitest and `tsc`:

1. **Verify `inspectRoutes(app)` displays your named middleware function cleanly:**
   ```ts
   import { Hono } from 'hono'
   import { inspectRoutes } from 'hono/dev'
   import { digestHeader } from './index'

   const app = new Hono()
   app.use('/api/*', digestHeader())
   app.get('/api/ping', (c) => c.text('pong'))

   // Confirms `name` is `'digestHeader'` (not `''` or `'anonymous'`)
   console.log(inspectRoutes(app).filter((r) => r.isMiddleware))
   ```
2. **Verify `package.json` `exports` and `jsr.json` stay strictly aligned:**
   - `"types"` appears strictly before `"default"` in `package.json` `exports["./<name>"]`.
   - Zero `"require"` entries, zero `typesVersions`, and zero added runtime `dependencies`.
   - Matching `"./<name>": "./src/middleware/<name>/index.ts"` entry exists in `jsr.json`.
   - Zero imports from any sibling `src/middleware/<other>/` directory anywhere in `src/middleware/<name>/`.

---

## See Also

- [Middleware Subsystem](../subsystems/middleware.md) — Onion pipeline mechanics, global ordering, and built-in catalog
- [Auth and Security Middleware](../subsystems/auth-and-security-middleware.md) — Reference implementations for `cors`, `csrf`, `bodyLimit`, `secureHeaders`, and `serveStatic`
- [Caching and Compression](../subsystems/caching-and-compression.md) — Reference implementations for `etag`, `compress`, `cache`, and `contextStorage`
- [Build, Packaging, and Declaration Emit](../build-and-packaging.md) — ESM-only exports, `jsr.json`, and `build/dts-plugins.ts`
- [Security Engineering Guide](../security.md) — Threat model, `timingSafeEqual`, ReDoS avoidance, and prototype-pollution guards
