# Testing, Debugging, and Verification Guide

Because Hono builds directly on Web Standard `Request` and `Response` primitives, almost every router, middleware, helper, validator, JSX component, RPC client utility, and runtime adapter can be tested deterministically in-process—without binding TCP ports, booting cloud emulators, or mocking Node HTTP sockets.

> **See also:** [Architecture Overview](ARCHITECTURE.md), [Request Lifecycle Guide](guides/request-lifecycle.md), [Security Engineering Guide](security.md), [Build & Packaging](build-and-packaging.md), [Writing Middlewares](guides/writing-middleware.md), and [Writing Adapters](guides/writing-adapters.md).

---

## Verified Local Commands

Run all commands from the repository root:

- **Run unit tests (single file or directory):**
  ```sh
  ./node_modules/.bin/vitest run --config vitest.local.mjs <path-to-test-file>
  ```
- **Type-check the core codebase:**
  ```sh
  ./node_modules/.bin/tsc -p tsconfig.json --noEmit --skipLibCheck
  ```
- **Run a quick TypeScript scratch or reproduction script:**
  ```sh
  ./node_modules/.bin/tsx <script.ts>
  ```
- **Type-check a standalone runtime adapter package:**
  ```sh
  ./node_modules/.bin/tsc -p adapters/<platform>/tsconfig.json --noEmit
  ```
- **Run `.d.ts` declaration-emit verification tests:**
  ```sh
  ./node_modules/.bin/vitest run --config vitest.local.mjs build/declaration-emit.test.ts
  ```

During development, iterate rapidly against the narrowest colocated test file, then run the enclosing subsystem folder (for example, `src/router/`, `src/middleware/etag/`, or `adapters/aws-lambda/`) together with `tsc` before wrapping up.

---

## Test Suite Architecture

| Suite Location | Tooling | Purpose |
|---|---|---|
| `src/**/*.test.ts`, `src/**/*.test.tsx` | Vitest (`vitest.local.mjs`) | Colocated unit & integration tests for core, routers, middlewares, helpers, JSX, client, validator, utils |
| `src/router/common.case.test.ts` | Vitest | Shared cross-router matrix exercising `RegExpRouter`, `TrieRouter`, `PatternRouter`, `LinearRouter`, and `SmartRouter` identically |
| `adapters/<platform>/src/**/*.test.ts` | Vitest | Standalone adapter unit tests (event translation, header sanitization, binary/BOM round-tripping, static/WS wrappers) |
| `build/declaration-emit.test.ts` | Vitest + `tsc` | Compiles `build/fixtures/` under `moduleResolution: NodeNext` against emitted `.d.ts` files |
| `runtime-tests/` | Platform runners (CI) | Multi-runtime integration harnesses for Cloudflare Workers, Deno, Bun, Fastly, and Node |

---

## Practical Testing Patterns

### 1. In-Process HTTP Testing With `app.request()`

`app.request(pathOrRequest, init?, env?, executionCtx?)` resolves relative paths against `http://localhost` and calls `app.fetch()` directly.

```ts
import { Hono } from '../../hono'
import { cors } from './index'

describe('CORS Vary preservation', () => {
  it('appends Vary: Origin without overwriting downstream Vary tokens', async () => {
    const app = new Hono()
    app.use('/api/*', cors({ origin: 'https://example.com' }))
    app.get('/api/items', (c) => {
      c.header('Vary', 'Accept-Encoding', { append: true })
      return c.json({ items: [] })
    })

    const res = await app.request('/api/items', {
      headers: { Origin: 'https://example.com' },
    })
    expect(res.status).toBe(200)
    const vary = res.headers.get('Vary') ?? ''
    expect(vary).toContain('Accept-Encoding')
    expect(vary).toContain('Origin')
  })
})
```

### 2. Verifying `HTTPException` Propagation to `app.onError`

Always confirm that fatal middleware and validator rejections throw `HTTPException` (not silent `c.text(..., 401)` responses or plain `Error`) so `app.onError` sees every rejection:

```ts
import { HTTPException } from '../../http-exception'

it('surfaces 401 HTTPException with escaped WWW-Authenticate to app.onError', async () => {
  const captured: number[] = []
  const app = new Hono()
  app.onError((err, c) => {
    if (err instanceof HTTPException) {
      captured.push(err.status)
      return err.getResponse()
    }
    return c.text('Internal Error', 500)
  })
  app.use('/admin/*', basicAuth({ username: 'root', password: 'secret', realm: 'Admin "Zone"' }))
  app.get('/admin/home', (c) => c.text('ok'))

  const res = await app.request('/admin/home')
  expect(res.status).toBe(401)
  expect(res.headers.get('WWW-Authenticate')).toBe('Basic realm="Admin \\"Zone\\""')
  expect(captured).toEqual([401])
})
```

### 3. Testing `HEAD`, `204`, `304`, and Streaming Responses in Post-Response Middlewares

Post-response middlewares (`etag`, `compress`, caching, encoders) should explicitly exercise:
- `HEAD` requests (matching headers preserved, empty/null body)
- `204 No Content` and non-`2xx` error responses (passed through untouched)
- `304 Not Modified` (retaining `RETAINED_304_HEADERS`: `cache-control`, `content-location`, `date`, `etag`, `expires`, `vary`)
- Streaming `ReadableStream` responses (verifying stream cloning and cancellation of discarded streams)

### 4. Testing Concurrent Async JSX Context Isolation

Whenever changing `src/jsx/context.ts`, `src/jsx/streaming.ts`, or async rendering, write a concurrency test with staggered `await` delays so two render trees overlap deterministically:

```tsx
it('isolates Context.Provider values across interleaved async renders', async () => {
  const TenantCtx = createContext('none')
  const SlowBadge = async ({ ms }: { ms: number }) => {
    await new Promise((r) => setTimeout(r, ms))
    return <span>{useContext(TenantCtx)}</span>
  }

  const [a, b] = await Promise.all([
    (<TenantCtx.Provider value="tenant-A"><SlowBadge ms={20} /></TenantCtx.Provider>).toString(),
    (<TenantCtx.Provider value="tenant-B"><SlowBadge ms={5} /></TenantCtx.Provider>).toString(),
  ])
  expect(a).toBe('<span>tenant-A</span>')
  expect(b).toBe('<span>tenant-B</span>')
})
```

### 5. Testing Streaming Helpers (`stream`, `streamText`, `streamSSE`)

Always drain the returned `ReadableStream` to EOF (`await res.text()`) in tests—if `stream.close()` was accidentally omitted from `finally`, `await res.text()` hangs until Vitest times out. Explicitly test:
- CR/LF (`\r`, `\n`) injection attempts in single-line metadata (`event`, `id`, `retry`) throwing before writing
- Synchronous `onError` callbacks (`(e) => { ... }`) AND asynchronous `onError` callbacks (`async (e, s) => { ... }`)
- Errors thrown inside both `cb` and `onError` still closing the stream cleanly

### 6. Testing `hc` RPC Client In-Process

Bind `hc` directly to `app.request` (or use `testClient(app)` from `hono/testing`) so end-to-end client/server tests run without sockets:

```ts
const client = hc<AppType>('http://localhost', {
  fetch: (input, init) => app.request(input, init),
})
```

For negative tests of `replaceUrlParam`, `mergePath`, `deepMerge`, and `parseResponse`, test `//evil.com` and `/\evil.com` host-override payloads, metacharacter parameter names, class instances (`Headers`, `AbortSignal`, `URLSearchParams`), and `DetailedError` properties (`statusCode`, `detail`).

### 7. Testing Type-Level Contracts

Hono uses compile-time assertions (`Expect<Equal<A, B>>` from `src/utils/types.ts` and Vitest's `expectTypeOf`) alongside `tsc -p tsconfig.json --noEmit --skipLibCheck` to lock down inference for `hc`, `validator()`, `ContextVariableMap`, and `Hono` route chaining. Always run `tsc` after changing generic signatures—Vitest transforms TypeScript with esbuild/oxc and does not perform full type-checking on its own.

---

## Debugging Common Failures

- **Quick one-off reproduction with `tsx`:**
  ```sh
  ./node_modules/.bin/tsx -e "import { Hono } from './src/hono'; const app = new Hono(); app.get('/hi', (c) => c.text('ok')); console.log(await (await app.request('/hi')).text())"
  ```
- **Router fallback mysteries:** Call `getRouterName(app)` from `hono/dev` after one `await app.request(...)`. If `SmartRouter` unexpectedly fell back to `TrieRouter`, register the same routes directly on `new RegExpRouter()` to inspect the exact `UnsupportedPathError(path)` message.
- **Stream tests hanging until timeout:** Almost always caused by a missing `stream.close()` in `finally` or a `ReadableStream` that was neither consumed nor canceled (`await res.body?.cancel()`).
- **Unhandled rejection during `HonoRequest` multi-read tests:** Check that `c.req.bodyCache` checks the requested cache slot (e.g., `formData`) before touching `raw.arrayBuffer()`, and that `Content-Type` is read before consuming `raw.arrayBuffer()`.
- **`NodeNext` augmentation failures:** Run `./node_modules/.bin/vitest run --config vitest.local.mjs build/declaration-emit.test.ts` and inspect `build/dts-plugins.ts` (`addExtensionToModuleAugmentationInDts`).

---

## Per-Subsystem Regression Checklists

### Routers (`src/router/**`) — see [routers.md](subsystems/routers.md)
- [ ] Shared routing & pattern-rejection cases added to `src/router/common.case.test.ts` across `RegExpRouter`, `PatternRouter`, `LinearRouter`, `TrieRouter`, and `SmartRouter`.
- [ ] Compiled routers (`RegExpRouter`, `SmartRouter`) assert `add()` after `match()` throws `MESSAGE_MATCHER_IS_ALREADY_BUILT`.
- [ ] Rejected patterns throw `UnsupportedPathError(path)` including the offending `path`; `SmartRouter` falls back cleanly to `TrieRouter`.
- [ ] `METHOD_NAME_ALL` (`'ALL'`) and every method in `METHODS` (including `'query'`) tested.

### Middlewares (`src/middleware/**`) — see [middleware.md](subsystems/middleware.md), [auth-and-security-middleware.md](subsystems/auth-and-security-middleware.md), [caching-and-compression.md](subsystems/caching-and-compression.md)
- [ ] Required factory options validated synchronously (`Error` at init); frozen (`Object.freeze`) and shared options objects never mutated.
- [ ] Fatal request rejections throw `HTTPException` (with escaped `WWW-Authenticate` on `401`) and reach `app.onError`.
- [ ] Post-response middlewares test `HEAD`, `204`, `304` (`RETAINED_304_HEADERS`), non-`2xx`, and streaming responses (cloning before read, canceling discarded streams).
- [ ] Header-varying middlewares test that pre-existing downstream `Vary` values are preserved alongside newly appended tokens.
- [ ] Media-type checks test mixed-case `Content-Type` headers with parameters (`Multipart/Form-Data; boundary=...`).
- [ ] Middleware `declare module` augmentations keep bare relative specifiers in `src/` and have fixture tests in `build/declaration-emit.test.ts`.

### Helpers (`src/helper/**`) — see [helpers.md](subsystems/helpers.md), [streaming-and-websockets.md](subsystems/streaming-and-websockets.md)
- [ ] Streaming helpers test CR/LF rejection in metadata, sync + async `onError`, and guaranteed `stream.close()` on thrown errors.
- [ ] Proxy helpers include negative tests for all RFC hop-by-hop headers and non-forwarding of incoming `host` to a different upstream.
- [ ] Cookie helpers test invalid `__Secure-`/`__Host-` prefixes, control chars and lone quotes, and cross-cookie signed-cookie replay rejection (`a=val.sig` replayed under `b`).
- [ ] Helper types compile without `"dom"` in `tsconfig.json` `lib`.

### Client & Validator (`src/client/**`, `src/validator/**`) — see [client-and-validator.md](subsystems/client-and-validator.md)
- [ ] Client URL builders test host-override payloads (`//evil.com`, `/\evil.com`) and regex metacharacters in param names.
- [ ] `deepMerge` tests preservation of class instances (`Headers`, `AbortSignal`, `URLSearchParams`, custom agents) alongside plain-object merging.
- [ ] Client unwrapping helpers throw `DetailedError` with `statusCode`, `detail`, and parsed payload on `!res.ok`.
- [ ] Validator tests mixed-case media types with parameters (including `+json` vendor types), `HTTPException(400)` on malformed JSON/FormData, `bodyCache.formData` reuse, independent `c.req.json()` objects, and null-prototype accumulation against `__proto__`, `constructor`, and `toString`.

### JSX (`src/jsx/**`, `src/utils/html.ts`) — see [jsx.md](subsystems/jsx.md), [jsx-dom.md](subsystems/jsx-dom.md)
- [ ] Untrusted strings (`& < > ' "`) escaped by default; `raw()` opt-out tested explicitly; plain objects never traversed as child arrays.
- [ ] Interleaved concurrent async renders verify `Context.Provider` isolation across `await`.

### Utils & Security (`src/utils/**`) — see [utils-and-internals.md](utils-and-internals.md), [security.md](security.md)
- [ ] Prototype-pollution inputs (`toString`, `valueOf`, `constructor`, `constructor.prototype`, `__proto__`) tested on every untrusted-key lookup/parser.
- [ ] Pathological inputs (long repeated slashes/delimiters, control characters, lone/unclosed quotes) verify linear-time completion and explicit rejection.
- [ ] MIME helpers (`src/utils/mime.ts`) test case-insensitive trailing alphanumeric extensions, `; charset=utf-8` on textual/HTML/CSS/JS/XML/XHTML/SVG types vs omitted on binary/`application/json`, caller override maps, and parameter stripping in `getExtension()`.
- [ ] Filepath helpers (`src/utils/filepath.ts`) test default-document appending, `\` → `/` normalization, `..` traversal rejection, and relative-root escape rejection (`//etc/passwd` returning `undefined`).
- [ ] JWT tests cover explicit `alg`, `alg: none` rejection, `crit` header rejection, non-canonical base64url rejection, and typed `Jwt*` errors.

### Runtime Adapters (`adapters/**`) — see [adapters.md](subsystems/adapters.md), [edge-adapters.md](subsystems/edge-adapters.md)
- [ ] Non-ASCII incoming headers (`> 0x7F`) sanitized without throwing in `Headers`.
- [ ] Multiple `Set-Cookie` response headers (with `Expires=Wed, 21 Oct ...` commas) preserved distinctly.
- [ ] Binary base64 payloads and UTF-8 text with leading BOM (`\uFEFF`) preserved byte-for-byte.
- [ ] Standalone adapter type-check (`./node_modules/.bin/tsc -p adapters/<platform>/tsconfig.json --noEmit`) passes.


---

## Testing Recipe Book: Concrete Patterns by Scenario

### Recipe 1: Verifying `HonoRequest` Multi-Read `bodyCache` and JSON Isolation

```ts
it('returns independent parsed JSON objects and preserves cached FormData', async () => {
  const app = new Hono()
  app.use('/items', async (c, next) => {
    const body = await c.req.json()
    body.mutated = true // Must NOT leak into downstream handler!
    await next()
  })
  app.post('/items', async (c) => {
    const body = await c.req.json()
    return c.json({ hasMutated: 'mutated' in body, name: body.name })
  })

  const res = await app.request('/items', {
    method: 'POST',
    headers: { 'Content-Type': 'Application/JSON; charset=utf-8' },
    body: JSON.stringify({ name: 'widget' }),
  })
  expect(await res.json()).toEqual({ hasMutated: false, name: 'widget' })
})
```

### Recipe 2: Testing `etag` With `HEAD`, `204`, and `304 Not Modified`

```ts
it('handles HEAD symmetrically and retains RFC 9110 headers on 304', async () => {
  const app = new Hono()
  app.use('*', etag())
  app.get('/doc', (c) => {
    c.header('Cache-Control', 'max-age=60')
    c.header('Vary', 'Accept-Encoding', { append: true })
    c.header('X-Custom-Drop', 'should-not-remain-on-304')
    return c.text('hello world')
  })
  app.get('/empty', (c) => c.body(null, 204))

  const getRes = await app.request('/doc')
  const tag = getRes.headers.get('ETag')!
  expect(tag).toBeTruthy()

  const headRes = await app.request('/doc', { method: 'HEAD' })
  expect(headRes.status).toBe(200)
  expect(headRes.headers.get('ETag')).toBe(tag)
  expect(await headRes.text()).toBe('')

  const notModRes = await app.request('/doc', {
    headers: { 'If-None-Match': tag },
  })
  expect(notModRes.status).toBe(304)
  expect(notModRes.headers.get('ETag')).toBe(tag)
  expect(notModRes.headers.get('Cache-Control')).toBe('max-age=60')
  expect(notModRes.headers.get('Vary')).toContain('Accept-Encoding')

  const emptyRes = await app.request('/empty')
  expect(emptyRes.status).toBe(204)
})
```

### Recipe 3: Testing Cross-Cookie Signed-Cookie Replay Rejection

```ts
it('rejects replaying a signed cookie value under a different cookie name', async () => {
  const secret = 'super-secret-key'
  const app = new Hono()
  app.get('/issue', async (c) => {
    await setSignedCookie(c, 'theme', 'admin', secret)
    return c.text('ok')
  })
  app.get('/check', async (c) => {
    const role = await getSignedCookie(c, secret, 'role')
    return c.json({ role })
  })

  const issueRes = await app.request('/issue')
  const setCookieHeader = issueRes.headers.get('Set-Cookie')!
  const signedVal = setCookieHeader.split(';')[0].split('=')[1]

  // Replay `theme=<signedVal>` under cookie name `role`:
  const checkRes = await app.request('/check', {
    headers: { Cookie: `role=${signedVal}` },
  })
  expect(await checkRes.json()).toEqual({ role: false })
})
```

### Recipe 4: Testing Adapter Non-ASCII Headers, Multi `Set-Cookie`, and UTF-8 BOM

```ts
it('sanitizes non-ASCII headers, keeps Set-Cookie separate, and preserves UTF-8 BOM', async () => {
  const app = new Hono()
  app.get('/export.csv', (c) => {
    c.header('Set-Cookie', 'a=1; Expires=Wed, 21 Oct 2026 07:28:00 GMT', { append: true })
    c.header('Set-Cookie', 'b=2; Path=/', { append: true })
    return c.text('\uFEFFid,name\n1,Ada', 200, {
      'Content-Type': 'Text/CSV; charset=utf-8',
    })
  })

  const handler = handle(app)
  const result = await handler({
    version: '2.0',
    rawPath: '/export.csv',
    headers: { 'x-note': 'hello-東京' },
    requestContext: { http: { method: 'GET' } },
  } as any, {} as any)

  expect(result.statusCode).toBe(200)
  expect(result.cookies).toHaveLength(2)
  expect(result.body.startsWith('\uFEFF')).toBe(true)
})
```

### Recipe 5: Testing Prototype-Pollution Immunity in `parseBody` & `getMimeType`

```ts
it('blocks __proto__, constructor, prototype, and toString collisions', async () => {
  expect(getMimeType('file.toString')).toBeUndefined()
  expect(getMimeType('file.constructor')).toBeUndefined()

  const req = new Request('http://localhost/submit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: '__proto__.polluted=1&constructor.prototype.polluted=2&safe.key=ok',
  })
  const parsed = await parseBody(req, { dot: true })
  expect(({} as any).polluted).toBeUndefined()
  expect(Object.getPrototypeOf(parsed)).toBeNull()
  expect((parsed.safe as any).key).toBe('ok')
})
```

---

## Benchmarking and Performance Hygiene Notes

While unit tests under `vitest.local.mjs` verify correctness, hot-path changes in `src/router/**`, `src/utils/url.ts`, `src/hono-base.ts`, `src/context.ts`, or `src/jsx/base.ts` also affect throughput and memory allocation profiles (measured separately in `benchmarks/` and `perf-measures/`). Keep hot paths free of `new URL()`, dynamic `new RegExp()` inside `match()`, unnecessary intermediate `{}` / `Map` allocations, and backtracking regexes.
