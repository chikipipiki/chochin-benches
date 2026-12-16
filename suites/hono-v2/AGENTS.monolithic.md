# Architecture Decision Records (Monolithic)

Follow every architecture decision below whenever your changes touch its listed scope.

---

### [adapters-sanitize-headers-and-preserve-binary-or-bom-bodies] Runtime adapters sanitize non-ASCII headers, keep Set-Cookie multi-valued, and preserve BOM/binary bodies

### Context

Cloud event payloads (AWS API Gateway, ALB, Lambda@Edge) carry raw header strings that may contain non-ASCII characters (throwing `TypeError` in Web `Headers`), multiple `Set-Cookie` headers (which break if joined with `,`), and binary or UTF-8 BOM text bodies (which `TextDecoder` corrupts by default by stripping leading `\uFEFF`).

### Decision

Runtime adapters under `adapters/**` converting platform events to/from Web `Request` and `Response` MUST: (1) sanitize non-ASCII header values (`[^\x00-\x7F]`) before constructing `Headers`, (2) preserve multiple `Set-Cookie` headers separately (using `headers.getSetCookie()` or multi-value structures, never comma-joining them), and (3) preserve exact body bytes — including leading UTF-8 BOMs (`new TextDecoder('utf-8', { ignoreBOM: true })`) and base64-encoded binary payloads.

### Why

- Web `Headers.append()` throws synchronously on characters > `0x7F`, turning malformed client headers into uncaught 500s.
- Comma-joining `Set-Cookie` corrupts `Expires=Wed, 21 Oct ...` attributes across browsers.
- `new TextDecoder()` without `{ ignoreBOM: true }` silently drops leading UTF-8 BOM bytes in Lambda responses.
- Rejected: naive `Object.fromEntries(res.headers)` serialization — silently collapses duplicate `Set-Cookie` headers.

### Consequences

- Adapter changes must include tests for non-ASCII incoming headers, multiple `Set-Cookie` response headers, binary bodies, and leading UTF-8 BOMs.

### Reuse

Follow `sanitizeHeaderValue` and body encoding/decoding in `adapters/aws-lambda/src/handler.ts` and `adapters/lambda-edge/src/handler.ts`.

- **Scope:** `adapters/**`
- **Tags:** adapter, http

---

### [adapters-stay-isolated-and-confine-platform-apis] Runtime adapters stay isolated from each other and confine platform APIs to the boundary

### Context

`adapters/` hosts standalone `@hono/*` deployment adapter packages (`ant`, `aws-lambda`, `bun`, `cloudflare-pages`, `cloudflare-workers`, `deno`, `lambda-edge`, `netlify`, `service-worker`, `vercel`), moved out of `src/adapter/` in Hono v5 (`#5499`). Cross-importing between adapters drags Node, Bun, or Deno builtins into incompatible runtimes.

### Decision

Each runtime adapter package under `adapters/<platform>/` MUST NOT import from any sibling `adapters/<other>/` package. Platform-specific `node:*` imports and runtime globals (`Deno`, `Bun`, `caches`) are permitted ONLY inside that platform's adapter package and MUST be translated at the boundary into Web Standard `Request` / `Response` objects before invoking `app.fetch`.

### Why

- Zero cross-adapter edges ensure `@hono/cloudflare-workers` never pulls in `node:stream/promises` from `@hono/aws-lambda`.
- Translating platform events at the outer edge keeps every route handler and middleware 100% portable.
- Rejected: sharing a common `adapters/shared-node.ts` across serverless adapters — couples Node-backed and edge-only adapters.

### Consequences

- Shared platform-agnostic logic needed by multiple adapters (e.g., base64 encoding, static-file resolution, SSG helpers) belongs in core `src/utils/`, `src/helper/`, or `src/middleware/`.

### Reuse

Follow the boundary translation in `adapters/aws-lambda/src/handler.ts` and the thin wrapper in `adapters/bun/src/serve-static.ts`.

- **Scope:** `adapters/**`
- **Tags:** adapter, architecture

---

### [auth-middlewares-use-timing-safe-equal] Auth middlewares compare secrets with timingSafeEqual and emit WWW-Authenticate

### Context

Comparing API keys, passwords, bearer tokens, or HMAC signatures with `===` leaks secret length and prefix bytes through timing side channels. Inconsistent 401 responses also break HTTP clients that expect RFC 9110 `WWW-Authenticate` challenges.

### Decision

Any middleware comparing credentials, tokens, API keys, or digests MUST use `await timingSafeEqual(...)` from `src/utils/buffer.ts` (never `===` or `!==`), MUST validate required secret/verifier options synchronously at factory initialization (throwing `Error` if missing or non-string), and MUST throw `HTTPException(401, { res })` containing a properly escaped `WWW-Authenticate` header on authentication failure.

### Why

- `timingSafeEqual` hashes both inputs with Web Crypto SHA-256 and runs a constant-time XOR comparison, working across all Web Standard runtimes.
- Escaping `\` and `"` inside quoted `realm` / challenge parameters prevents header injection.
- Rejected: `node:crypto`'s `timingSafeEqual` — breaks Cloudflare Workers and browsers.

### Consequences

- Credential comparison in middlewares is always `async` (using `await timingSafeEqual`).
- Multiple credential fields (e.g., username and password) should be compared with `Promise.all` so short-circuiting does not leak which field failed.

### Reuse

Import `timingSafeEqual` from `../../utils/buffer` and follow the factory validation and `WWW-Authenticate` challenge construction in `src/middleware/basic-auth/index.ts`.

- **Scope:** `src/middleware/**`
- **Tags:** middleware, security

---

### [compiled-routers-freeze-route-registration-after-first-match] Compiled routers freeze route registration after first match and honor METHOD_NAME_ALL

### Context

Compiled routers (`RegExpRouter`, `SmartRouter`) defer compiling their dispatch tables until the first `match()` call. Allowing `add()` after compilation would either silently ignore newly added routes or force expensive mid-traffic recompilation.

### Decision

Lazy-compiled routers under `src/router/**` MUST reject any `add()` call after the first `match()` by throwing `new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT)` imported from `src/router.ts`, and MUST handle `METHOD_NAME_ALL` (`'ALL'`) alongside every method in `METHODS` (including `'query'`).

### Why

- Using the shared `MESSAGE_MATCHER_IS_ALREADY_BUILT` constant ensures uniform diagnostics and tests across all compiled routers.
- Supporting `METHOD_NAME_ALL` and `METHODS` uniformly guarantees middleware registration (`app.use`) and RFC `QUERY` routes behave identically regardless of chosen router.
- Rejected: silently rebuilding matchers on late `add()` — hides route-registration-inside-handler memory leaks.

### Consequences

- Router unit tests must assert that calling `add()` after `match()` throws `MESSAGE_MATCHER_IS_ALREADY_BUILT`.

### Reuse

Import `MESSAGE_MATCHER_IS_ALREADY_BUILT`, `METHOD_NAME_ALL`, and `METHODS` from `../../router` as in `src/router/smart-router/router.ts` and `src/router/reg-exp-router/router.ts`.

- **Scope:** `src/router/**`
- **Tags:** router

---

### [fatal-request-errors-throw-http-exception] Fatal request rejections throw HTTPException instead of silent responses or raw Error

### Context

Applications register global `app.onError` handlers to log, format, or customize error responses. When a middleware or validator returns an ad-hoc `c.text(..., 401)` or throws a plain `Error`, `app.onError` either never sees the rejection or collapses it into a 500 Internal Server Error.

### Decision

Fatal request rejections in middlewares and validators (400 malformed payloads, 401/403 authentication or origin failures, 413 payload limits, 429/503 policy rejections) MUST throw `new HTTPException(status, options)` from `src/http-exception.ts`; when custom response headers or structured bodies are required (such as `WWW-Authenticate` or `Retry-After`), construct a `Response` and pass `{ res }`.

### Why

- `HTTPException` carries a typed `ContentfulStatusCode` and optional `Response` through `app.onError` while still rendering a clean default `Response` via `getResponse()`.
- Factory configuration errors (missing required options at setup time) still throw synchronous `Error` so misconfiguration fails fast at startup rather than per request.
- Rejected: returning `c.text('Unauthorized', 401)` directly in auth/security middlewares — bypasses centralized error telemetry.

### Consequences

- Every request-time rejection path in `src/middleware/**` and `src/validator/**` must import `HTTPException` from `src/http-exception.ts`.

### Reuse

Import `HTTPException` from `../../http-exception` (or `../http-exception`) and follow `src/middleware/basic-auth/index.ts` when attaching custom headers via `{ res }`.

- **Scope:** `src/http-exception.ts`, `src/middleware/**`, `src/validator/**`
- **Tags:** http, middleware

---

### [http-media-types-case-insensitive-and-dynamic-regex-escaped] HTTP media types are normalized case-insensitively and dynamic RegExp inputs are escaped

### Context

HTTP `Content-Type` headers are case-insensitive and may include parameters (`application/JSON; charset=utf-8` or `Multipart/Form-Data; boundary=...`). Naive `startsWith()` or case-sensitive comparisons misclassify valid headers or over-match prefix collisions. Separately, building `new RegExp(...)` from dynamic parameter names or route keys without escaping metacharacters causes incorrect matching or regex injection.

### Decision

Code inspecting `Content-Type` media types across `src/middleware/**`, `src/validator/**`, `src/utils/**`, and `adapters/**` MUST strip parameters and compare lowercase (`contentType.split(';')[0].trim().toLowerCase()`). Any code constructing `new RegExp(...)` from dynamic keys or parameter names MUST escape regex metacharacters (`str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')`) first.

### Why

- RFC 9110 defines media types and parameter names as case-insensitive; `startsWith('multipart/form-data')` fails on `Multipart/Form-Data` and over-matches prefix collisions.
- Escaping dynamic `RegExp` inputs prevents parameter names containing `.`, `+`, `*`, `$`, or `(` from corrupting URL substitution or route matching.
- Rejected: case-sensitive `startsWith` checks on raw `Content-Type` strings or unescaped `new RegExp('/:' + key)` concatenation.

### Consequences

- Middleware, client, validator, and adapter changes parsing `Content-Type` must test mixed-case media types and parameters, and any dynamic regex builder must test metacharacter inputs.

### Reuse

Follow `c.req.header('content-type')?.split(';')[0].trim().toLowerCase()` in `src/middleware/method-override/index.ts` and `k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')` in `src/client/utils.ts`.

- **Scope:** `src/middleware/**`, `src/client/**`, `src/validator/**`, `src/utils/**`, `adapters/**`
- **Tags:** http, security, middleware

---

### [jsx-async-providers-isolate-context-per-tree] Async JSX providers isolate context values per render tree

### Context

Hono supports async server components and streaming SSR (`renderToReadableStream` / `Suspense`). Multiple requests render concurrently on the same single-threaded JS isolate; if `Context.Provider` mutates a shared global value stack across `await` boundaries, one user's session or locale leaks into another user's HTML response.

### Decision

`Context.Provider` and async JSX rendering under `src/jsx/**` MUST isolate provider values per render tree and per async branch (snapshotting/restoring or keying state by the render-tree context object rather than mutating a shared module-level stack across `await` points).

### Why

- Concurrent SSR requests interleave at every `await`; tree-isolated provider state prevents cross-request data leaks.
- Keying async callbacks by a unique per-tree `context` object (`WeakMap`) also prevents memory leaks once rendering completes.
- Rejected: pushing/popping a single global array around async component execution — breaks immediately under concurrent `Promise.all` or interleaved requests.

### Consequences

- Any new JSX hook, context helper, or streaming renderer in `src/jsx/**` must include a concurrency test verifying two interleaved async renders never observe each other's provider values.

### Reuse

Follow the isolated provider value handling in `src/jsx/context.ts` and per-tree context objects in `src/jsx/streaming.ts`.

- **Scope:** `src/jsx/**`
- **Tags:** jsx

---

### [jsx-escapes-text-unless-marked-html-escaped] JSX and HTML helpers escape strings by default unless tagged with raw()

### Context

Hono's built-in JSX runtime and `html` tagged template render server-side HTML strings directly into `Response` bodies. Failing to escape interpolated strings causes XSS, while accidentally treating plain objects as iterable child arrays corrupts rendering or exposes unexpected properties.

### Decision

All string interpolation in `src/jsx/**` and `src/utils/html.ts` MUST HTML-escape `& < > ' "` unless the value is explicitly marked as `HtmlEscapedString` (`isEscaped === true`) via `raw()` from `src/utils/html.ts`. Child traversal MUST treat only genuine arrays (`Array.isArray`) as child lists — never arbitrary plain objects — and `StringBuffer` assembly MUST flush `HtmlEscapedCallback` hooks through `HtmlEscapedCallbackPhase`.

### Why

- Escaping by default with an explicit `raw()` opt-out makes XSS impossible by accident in JSX and `html` templates.
- Checking `Array.isArray` avoids misinterpreting plain object children as array-like collections.
- Rejected: trusting a custom `toString()` or `__html` convention without the `isEscaped` marker — weakens the boundary between trusted markup and user data.

### Consequences

- Any new JSX intrinsic helper or HTML template utility must pass untrusted text through `escapeToBuffer` / `stringBufferToString` and only bypass escaping via `raw()`.

### Reuse

Use `raw`, `HtmlEscapedString`, `HtmlEscapedCallbackPhase`, and `stringBufferToString` from `src/utils/html.ts`.

- **Scope:** `src/jsx/**`, `src/utils/html.ts`
- **Tags:** jsx, security, utils

---

### [jwt-and-crypto-require-explicit-algorithm-and-canonical-encoding] JWT and crypto utilities require explicit algorithms, Web Crypto, and canonical encoding

### Context

Cryptographic token verification fails catastrophically when implementations accept attacker-controlled `alg` headers (algorithm confusion / `alg: none`), ignore critical (`crit`) headers, accept malleable non-canonical base64url signatures, or depend on Node-only crypto APIs.

### Decision

Token signing and verification under `src/utils/jwt/**`, `src/utils/crypto.ts`, and `src/utils/encode.ts` MUST use Web Crypto (`crypto.subtle`), require an explicit caller-supplied algorithm allowlist (never trusting an unverified header `alg`, rejecting `alg: none` and any `crit` header), enforce canonical unpadded base64url encoding/decoding, and throw typed `Jwt*` error subclasses from `src/utils/jwt/types.ts` instead of generic `Error`.

### Why

- Explicit caller-supplied `alg` closes HMAC/RSA key-confusion attacks.
- Canonical signature encoding prevents signature malleability bypasses against replay caches.
- Typed `Jwt*` errors allow middlewares to distinguish expired vs. malformed vs. signature-mismatched tokens cleanly.
- Rejected: accepting `alg` implicitly from the decoded JWT header when caller omits it — historical CVE class.

### Consequences

- New token/signature utilities must expose explicit `alg` options and reject unknown or `crit` header extensions.

### Reuse

Use `encodeBase64Url`/`decodeBase64Url` from `src/utils/encode.ts`, `crypto.subtle` via `src/utils/crypto.ts`, and `isTokenHeader` / `Jwt*` error classes from `src/utils/jwt/`.

- **Scope:** `src/utils/jwt/**`, `src/utils/crypto.ts`, `src/utils/encode.ts`
- **Tags:** utils, security

---

### [middleware-module-augmentation-keeps-bare-relative-specifier] Middleware module augmentations keep bare relative specifiers in src and rewrite .js in emitted .d.ts

### Context

Middlewares that extend `ContextVariableMap` or other core Hono interfaces use TypeScript `declare module` augmentation. Under `moduleResolution: NodeNext`, consumers need a `.js` extension (e.g. `'../../index.js'`) in the published `.d.ts` files, but Deno fails type-checking (`TS2664`) if `src/` references `'../../index.js'` where no `.js` file exists.

### Decision

Any `declare module` augmentation inside `src/middleware/**` MUST target the bare relative source specifier (e.g. `declare module '../..'` for `src/middleware/<name>/index.ts`), NEVER `'../../index.js'`. The `.js` extension MUST be rewritten only in emitted `.d.ts` files via `addExtensionToModuleAugmentationInDts` in `build/dts-plugins.ts`, and every middleware that adds a `ContextVariableMap` or core module augmentation MUST be covered by a fixture test in `build/declaration-emit.test.ts`.

### Why

- Deno resolves `src/` TypeScript files directly without built `.js` artifacts; writing `'../../index.js'` in `src/` breaks `deno test` / `deno check` with `TS2664`.
- Rewriting the specifier during `.d.ts` emit keeps both Deno source checks and downstream `NodeNext` TypeScript consumers working cleanly.
- Rejected: writing `declare module '../../index.js'` directly in `src/` — breaks Deno type-checking.
- Rejected: leaving `'../..'` un-rewritten in emitted `.d.ts` — fails to augment `hono` under `moduleResolution: NodeNext`.

### Consequences

- Adding or changing module augmentation in any middleware requires using bare `'../..'` in `src/` and verifying emitted `.d.ts` resolution in `build/declaration-emit.test.ts` (under `build/fixtures/`).

### Reuse

Follow `addExtensionToModuleAugmentationInDts` in `build/dts-plugins.ts` and existing fixtures in `build/declaration-emit.test.ts` (see `src/middleware/jwt/index.ts` for the `declare module '../..'` pattern).

- **Scope:** `src/middleware/**`, `build/**`
- **Tags:** middleware, architecture

---

### [middlewares-stay-isolated-and-named] Built-in middlewares stay isolated, named, and non-mutating on options

### Context

Each middleware under `src/middleware/<name>/` is published as an independent subpath export (`hono/<name>`). Tight coupling between middlewares inflates tree-shaken bundles, anonymous arrow handlers obscure stack traces, and mutating caller-supplied option objects causes subtle bugs when options are reused across routes.

### Decision

Middlewares under `src/middleware/<name>/` MUST NOT import from sibling `src/middleware/<other>/` directories (extract shared logic to `src/utils/` or `src/helper/` instead). Each factory MUST return a named `async function <name>(c, next)` handler typed as `MiddlewareHandler`, and MUST compute defaults into a new object or local variables rather than mutating the caller's `options` argument.

### Why

- Zero cross-middleware edges keep every `hono/<name>` subpath independently tree-shakable.
- Named handler functions surface clearly in stack traces and `inspectRoutes` diagnostics.
- Rejected: mutating `options.foo = default` in place (an older pattern still seen in a few legacy files) — breaks frozen or shared config objects.

### Consequences

- Shared helpers needed by two middlewares must be promoted to `src/utils/` before reuse.
- New and updated middlewares copy defaults via `{ ...defaults, ...options }` or local `const` bindings.

### Reuse

Follow the `const opts = { ...defaults, ...options } satisfies ...` and `return async function <name>(c, next)` pattern in `src/middleware/cors/index.ts` and `src/middleware/etag/index.ts`.

- **Scope:** `src/middleware/**`
- **Tags:** middleware, architecture

---

### [package-exports-are-esm-only-without-types-versions] Package exports are ESM-only without CJS or typesVersions

### Context

Hono v5 dropped CommonJS support (`#5114`) and removed `typesVersions` from `package.json` (`#5519`). Maintaining legacy `require` entries and `typesVersions["*"]` mirrors became dead weight once consumers resolved types exclusively through standard ESM `exports`.

### Decision

Every public subpath added under `package.json` `exports` MUST declare an ESM-only entry (`types` and `default` pointing at `./dist/...`) and mirror the subpath in `jsr.json` when published to JSR. Do NOT add `require` conditions or `typesVersions` to `package.json`. Each middleware, helper, or domain entry point MUST live at `src/<domain>/<name>/index.ts` with a leading `@module` JSDoc block.

### Why

- Dropping CJS and `typesVersions` eliminates dual-package hazard and removes 200+ lines of error-prone duplicate manifest mappings.
- Keeping `src/<domain>/<name>/index.ts` uniform ensures `vp pack` and `publint` emit consistent ESM and `.d.ts` trees.
- Rejected: keeping `typesVersions` for legacy `node10` TypeScript resolution — v5 targets modern ESM tooling.

### Consequences

- Adding a new built-in middleware, helper, router, or handler subpath requires updating `package.json` `exports` and `jsr.json`, without touching `typesVersions`.

### Reuse

Follow existing entries in `package.json` (`exports`) and `jsr.json`, and include a top-of-file `/** @module ... */` header as in `src/middleware/etag/index.ts`.

- **Scope:** `package.json`, `jsr.json`
- **Tags:** architecture

---

### [proxy-and-cookie-helpers-strip-hop-headers-and-enforce-prefixes] Proxy and cookie helpers enforce RFC hop-by-hop stripping and cookie prefix security

### Context

Forwarding incoming request headers verbatim to an upstream origin breaks HTTP/1.1 framing and leaks hop-by-hop or wrong `Host` headers. Similarly, setting cookies with `__Secure-` or `__Host-` prefixes without enforcing RFC 6265bis attributes silently creates invalid or insecure cookies.

### Decision

Proxy helpers under `src/helper/proxy/**` MUST strip hop-by-hop headers (`connection`, `keep-alive`, `proxy-authenticate`, `proxy-authorization`, `te`, `trailer`, `transfer-encoding`, `upgrade`) and MUST NOT forward the incoming `host` header verbatim to a different upstream target. Cookie helpers under `src/helper/cookie/**` MUST enforce `__Secure-` (`secure: true`) and `__Host-` (`secure: true`, `path: '/'`, no `domain`) prefix constraints and validate names/values against control characters and lone quotes.

### Why

- Stripping hop-by-hop headers prevents request smuggling and upstream TLS/SNI mismatches.
- Enforcing cookie prefixes at helper call time catches misconfiguration immediately instead of letting browsers silently drop security cookies.
- Rejected: trusting callers to remember `secure: true` on `__Host-` cookies — easy to misconfigure in dev/prod parity gaps.

### Consequences

- Proxy and cookie helper changes must keep explicit negative tests for hop-by-hop headers and invalid prefix combinations.

### Reuse

Reuse the header filtering in `src/helper/proxy/index.ts` and the prefix validation in `src/helper/cookie/index.ts` and `src/utils/cookie.ts`.

- **Scope:** `src/helper/proxy/**`, `src/helper/cookie/**`
- **Tags:** helper, security, http

---

### [request-body-cache-derives-from-cached-bytes-and-reads-header-first] Request body cache derives representations from cached bytes and reads headers before consuming raw body

### Context

`HonoRequest` supports multiple reads of a request body across middlewares and handlers (`text()`, `arrayBuffer()`, `blob()`, `formData()`, `json()`). Consuming `raw` multiple times fails with `Body already used`, caching parsed JSON objects shares mutable references across callers, and Bun lazily generates multipart `Content-Type` boundaries only before `raw.arrayBuffer()` is consumed.

### Decision

Request body caching in `src/request.ts` (and middlewares/validators interacting with `c.req.bodyCache`) MUST: (1) check whether the requested representation is already cached before deriving from raw bytes (avoiding unhandled rejections when another slot like `formData` was already populated), (2) read `Content-Type` headers *before* consuming `raw.arrayBuffer()` when rebuilding a `Response` for derived representations, and (3) never cache mutable parsed JSON objects in `bodyCache` (parse fresh JSON objects from cached text so callers cannot mutate each other's state).

### Why

- Reading `Content-Type` before `raw.arrayBuffer()` avoids Bun's lazy multipart boundary mismatch (`incorrect MIME type/boundary`).
- Checking the requested cache slot first avoids firing an unhandled rejected `raw.arrayBuffer()` promise when middleware already populated `bodyCache.formData`.
- Parsing fresh JSON from cached text guarantees independent objects for every `c.req.json()` caller.
- Rejected: storing parsed JSON objects directly in `bodyCache.json` — mutations in middleware leak into downstream handlers.

### Consequences

- Code touching `c.req.bodyCache` must never rely on a `json` slot and must preserve header-first reads before consuming raw request bodies.

### Reuse

Follow `#cachedBody` and `bodyCache` handling in `src/request.ts`.

- **Scope:** `src/request.ts`, `src/validator/**`, `src/middleware/**`
- **Tags:** http, architecture

---

### [response-transform-middlewares-guard-head-and-status] Response-transform middlewares guard HEAD, non-OK, and bodiless statuses safely

### Context

Post-processing middlewares (ETag, compression, caching, pretty-JSON, custom encoders) inspect or replace `c.res` after `await next()`. Reading a body stream without cloning, wrapping a `204`/`304` response with a body, or stripping headers on `HEAD` requests causes runtime stream-locked crashes or RFC 9110 violations.

### Decision

Middlewares that inspect or transform `c.res` after `await next()` MUST: (1) skip non-`ok` responses and bodiless `204`/`304` statuses unless explicitly handling them, (2) preserve computed headers on `HEAD` requests without attaching a response body, (3) read bodies via `res.clone()` when the original body may still be returned, and `await res.body?.cancel()` before replacing `c.res`, and (4) retain RFC 9110 `RETAINED_304_HEADERS` (`cache-control`, `content-location`, `date`, `etag`, `expires`, `vary`) when emitting `304 Not Modified`.

### Why

- Canceling discarded `ReadableStream` bodies prevents resource leaks in Workers, Deno, and Node `undici`.
- Handling `HEAD` symmetrically with `GET` keeps caches and proxies consistent.
- Rejected: reading `await c.res.arrayBuffer()` unconditionally — locks the stream even when the transform decides not to rewrite the response.

### Consequences

- Post-response middlewares must test `HEAD`, `204`, non-`2xx`, and streaming responses explicitly.

### Reuse

Follow `res.clone()`, `await res.body?.cancel()`, and `RETAINED_304_HEADERS` in `src/middleware/etag/index.ts` and `HEAD` handling in `src/middleware/compress/index.ts`.

- **Scope:** `src/middleware/**`
- **Tags:** middleware, http

---

### [router-match-returns-zero-alloc-result-tuples] Router match() returns canonical zero-alloc Result<T> tuples on the hot path

### Context

`router.match(method, path)` executes on every incoming HTTP request. Allocating intermediate maps, `Object.fromEntries(...)` objects, or fresh RegExp instances per request dominates CPU time on microbenchmarks and edge isolates.

### Decision

Router `match()` implementations under `src/router/**` MUST return the canonical `Result<T>` tuple shape from `src/router.ts` (`[[handler, paramIndexMap][], paramStash]` or `[[handler, params][]]`), reuse a shared empty-result constant on miss, and compile regular expressions or trie nodes ahead of request matching rather than inside `match()`.

### Why

- Sharing prebuilt `ParamIndexMap` + `ParamStash` avoids allocating a fresh parameter object per matched middleware when routes share parameters.
- Keeping `match()` free of dynamic `new RegExp(...)` compilation preserves predictable sub-microsecond dispatch latency.
- Rejected: normalizing all routers to return `{ handlers, params }` wrapper objects — adds extra heap allocations on every request.

### Consequences

- `src/hono-base.ts` consumes both `Result<T>` tuple forms directly; any new router must match one of the two tuple shapes verbatim.

### Reuse

Return `Result<T>` from `../../router` and follow the `TrieRouter` / `RegExpRouter` tuple conventions in `src/router/trie-router/router.ts`.

- **Scope:** `src/router/**`
- **Tags:** router

---

### [routers-implement-minimal-contract-and-unsupported-path-fallback] Routers implement the minimal Router<T> contract and signal fallback via UnsupportedPathError

### Context

Hono ships five interchangeable routers (`RegExpRouter`, `TrieRouter`, `LinearRouter`, `PatternRouter`, `SmartRouter`) selectable per app or preset (`hono/tiny`, `hono/quick`). `SmartRouter` probes fast routers first and falls back automatically when a route pattern is unsupported.

### Decision

Every router under `src/router/<name>/` MUST implement `Router<T>` from `src/router.ts` (`name`, `add`, `match`), depend ONLY on `src/router.ts` and `src/utils/` (never `src/middleware/`, `src/helper/`, `src/adapter/`, or `src/jsx/`), and throw `UnsupportedPathError` (never a generic `Error`) whenever a route pattern exceeds what that router can compile.

### Why

- `SmartRouter` catches `UnsupportedPathError` specifically to advance to the next router while re-throwing genuine programming bugs.
- Keeping `src/router/**` decoupled from `Context`, middlewares, and adapters keeps `hono/tiny` tiny and lets routers remain generic over handler type `T`.
- Rejected: returning `null` from `add()` to signal unsupported routes — forces every caller to check return values and breaks `Router<T>`'s `void` signature.

### Consequences

- New routers or path features that cannot handle a syntax (e.g., complex regex constraints) must throw `new UnsupportedPathError(...)` so `SmartRouter` seamlessly delegates to `TrieRouter`.

### Reuse

Implement `Router<T>` and import `UnsupportedPathError` from `../../router`, following `src/router/smart-router/router.ts`.

- **Scope:** `src/router/**`, `src/router.ts`
- **Tags:** router, architecture

---

### [routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error] Routers validate route patterns uniformly, pass path to UnsupportedPathError, and keep checks compact

### Context

Hono ships four router implementations (`RegExpRouter`, `PatternRouter`, `LinearRouter`, `TrieRouter`) coordinated by `SmartRouter`. When a router encounters an unsupported or unsafe route pattern (such as invalid regex anchors, invalid parameter syntax, or unsupported wildcards), inconsistent validation across routers causes silent mismatches, runtime `SyntaxError`s, or broken `SmartRouter` fallback diagnostics.

### Decision

Router implementations under `src/router/**` MUST: (1) throw `new UnsupportedPathError(path)` (always passing the offending route `path`, never an empty argument) whenever rejecting a route pattern, (2) keep pattern-validation rules synchronized across all affected routers (`RegExpRouter`, `PatternRouter`, `LinearRouter`, `TrieRouter`) rather than patching only one router, (3) keep validation logic compact and linear-time (no catastrophic-backtracking regexes on route strings, respecting bundle-size budgets), and (4) place shared router validation helpers in `src/router/utils.ts` and shared cross-router tests in `src/router/common.case.test.ts`.

### Why

- Passing `path` to `UnsupportedPathError(path)` makes unsupported route diagnostics actionable instead of throwing bare unnamed errors.
- Synchronizing validation across `RegExpRouter`, `PatternRouter`, `LinearRouter`, and `TrieRouter` prevents fallback routers from silently accepting or mis-parsing patterns rejected by the primary router.
- Rejected: throwing generic `Error` or bare `new UnsupportedPathError()` — breaks `SmartRouter` fallback detection and omits the failing route.

### Consequences

- Any new route-syntax or parameter-name rejection must be checked across every router implementation (and `SmartRouter` / `Hono` integration tests) and keep bundle size minimal.

### Reuse

Follow `throw new UnsupportedPathError(path)` in `src/router/linear-router/router.ts` and `src/router/pattern-router/router.ts`, and `throw PATH_ERROR` in `src/router/reg-exp-router/node.ts`.

- **Scope:** `src/router/**`, `src/utils/url.ts`
- **Tags:** router, security

---

### [rpc-client-errors-use-detailed-error] RPC client response helpers throw DetailedError and stay browser-bundleable

### Context

`hono/client` is imported directly into browser frontends (React, Vite, Next.js) alongside server-side RPC callers. Pulling server-only modules into `src/client/` bloats frontend bundles, and throwing plain `Error(res.statusText)` strips HTTP status codes and structured error payloads needed by callers.

### Decision

Response-unwrapping helpers under `src/client/**` MUST throw `DetailedError` from `src/client/fetch-result-please.ts` (preserving `statusCode`, `detail`, and parsed response payload) when `!res.ok`, and `src/client/**` MUST import ONLY from `(root)` types and `src/utils/**` (never `src/middleware/`, `src/adapter/`, `src/router/`, `src/helper/`, or `node:*`).

### Why

- `DetailedError` gives callers structured error handling (`err.statusCode`, `err.detail`) without forcing manual `if (!res.ok)` boilerplate.
- Restricting imports to root types and `src/utils/**` keeps `hono/client` tiny and 100% browser-safe.
- Rejected: importing `HTTPException` or server helpers into `src/client/` — conflates server-throwing exceptions with client fetch errors.

### Consequences

- New client response helpers (e.g., streaming/NDJSON/text parsers) must reuse `DetailedError` on non-`ok` HTTP responses.

### Reuse

Import `DetailedError` and `fetchRP` from `src/client/fetch-result-please.ts` and follow `parseResponse` in `src/client/utils.ts`.

- **Scope:** `src/client/**`
- **Tags:** client, architecture

---

### [rpc-client-prevents-host-override-and-preserves-class-instances] RPC client prevents host override via path params, preserves class instances in merge, and avoids regex slash trimming

### Context

`hono/client` (`hc`) builds request URLs from route templates and merges user-supplied `RequestInit` options. Unchecked path-parameter substitution can rewrite `/api/:id` into `//evil.com/x` (changing the request host/SSRF), naive deep-merging destroys `Headers`/`AbortSignal`/`Agent` class instances, and `/\/+$/` regex trimming risks ReDoS.

### Decision

In `src/client/**`: (1) URL parameter substitution MUST ensure a non-network-path URL cannot become a protocol-relative network path (`//...` or `/\...`) after parameter replacement, (2) option merging (`deepMerge`) MUST recurse only into plain objects (`proto === null || Object.getPrototypeOf(proto) === null`) and preserve class instances (`Headers`, `AbortSignal`, `URLSearchParams`, custom agents) untouched, and (3) trailing-slash removal MUST use a linear loop instead of a backtracking regex.

### Why

- Blocking `//` and `/\` prefix formation stops SSRF and credential-leakage attacks via untrusted path params.
- Preserving class instances in `deepMerge` keeps `AbortSignal`, custom `fetch` agents, and `Headers` intact.
- Linear trailing-slash trimming runs in guaranteed $O(n)$ time.
- Rejected: checking `typeof x === 'object'` in `deepMerge` — flattens class instances into plain objects and strips prototype methods.

### Consequences

- Any new URL builder or request-init merger in `src/client/**` must test host-override payloads (`//evil.com`, `/\evil.com`) and class-instance preservation.

### Reuse

Use `mergePath`, `replaceUrlParam`, and `deepMerge` from `src/client/utils.ts`.

- **Scope:** `src/client/**`
- **Tags:** client, security

---

### [runtime-detection-centralized-in-adapter-helper] Runtime detection and env access stay centralized in helper/adapter without DOM-only types

### Context

Helpers and middlewares occasionally need runtime-specific behavior or environment bindings (`workerd`, `node`, `deno`, `bun`, `fastly`, `edge-light`). Scattering ad-hoc `typeof Deno !== 'undefined'` or `process.versions` checks across helpers leads to inconsistent detection, and leaking DOM-only types (`WebSocketEventMap`, `Window`) breaks Deno and Workers typechecks.

### Decision

Code outside `src/adapter/**` MUST detect runtimes and read environment variables exclusively through `getRuntimeKey()` and `env(c)` from `src/helper/adapter/index.ts` (never sniffing globals or `process.env` directly). Public helper types under `src/helper/**` (especially `src/helper/websocket/**`) MUST remain free of DOM-only global type dependencies so `tsconfig` without `"dom"` compiles cleanly.

### Why

- Centralizing runtime detection in `src/helper/adapter/index.ts` keeps User-Agent (`navigator.userAgent`) and fallback checks consistent as runtimes evolve.
- Avoiding DOM-only types lets Node, Deno, and Workers projects typecheck without pulling `lib.dom.d.ts`.
- Rejected: reading `globalThis.process.env` inside individual helpers — fails silently on Cloudflare Workers where bindings live on `c.env`.

### Consequences

- Any new runtime target is added in one place (`Runtime` union and `getRuntimeKey` in `src/helper/adapter/index.ts`).

### Reuse

Import `env` and `getRuntimeKey` from `../adapter` (inside `src/helper/**`) or `../../helper/adapter` (inside `src/middleware/**`).

- **Scope:** `src/helper/adapter/**`, `src/helper/**`
- **Tags:** helper, architecture

---

### [signed-cookies-bind-cookie-name-in-mac-input] Signed cookies bind cookie name and value with a 0xFF domain separator in HMAC input

### Context

Signing only a cookie's value allows an attacker who holds a valid signed cookie `a=value.sig` to replay that exact `value.sig` under another cookie name `b=value.sig` signed with the same secret. Using plain UTF-8 concatenation (`name=value`) also risks collisions with legacy v4 signatures over plain string values.

### Decision

Signed cookie generation and verification in `src/utils/cookie.ts` (and callers under `src/helper/cookie/**`) MUST compute the HMAC-SHA256 input over `[0xff, ...UTF8(name + '=' + value)]` via `signedData(name, value)`, binding both the cookie name and value while prefixing a `0xFF` byte that cannot occur in valid UTF-8.

### Why

- Binding `name` into the MAC prevents cross-cookie value/signature swapping between cookies sharing a secret.
- Because a cookie name cannot contain `=`, `name + '=' + value` is unambiguous.
- Prefixing `0xFF` (invalid in UTF-8 per RFC 3629) guarantees domain separation from any legacy v4 plain-string signature.
- Rejected: signing `value` alone or plain UTF-8 `${name}=${value}` — vulnerable to cross-cookie replay or v4 plain-string collisions.

### Consequences

- Any cookie signing helper or verification path must pass both cookie `name` and `value` into `signedData` / `makeSignature` / `verifySignature`.

### Reuse

Follow `signedData`, `makeSignature`, `verifySignature`, `serializeSigned`, and `parseSigned` in `src/utils/cookie.ts`.

- **Scope:** `src/utils/cookie.ts`, `src/helper/cookie/**`
- **Tags:** helper, security, utils

---

### [streaming-helpers-sanitize-frames-and-close-in-finally] Streaming helpers sanitize frame metadata, close in finally, and stash Context in WeakMap

### Context

Streaming helpers (`stream`, `streamText`, `streamSSE`, and future line/event streams) write framed data over long-lived `TransformStream` responses. Unsanitized CR/LF in metadata injects forged frames, missing `finally` cleanup leaks open HTTP connections, and strong references to `Context` leak memory on runtimes like Bun.

### Decision

Streaming helpers under `src/helper/streaming/**` MUST extend or wrap `StreamingApi` from `src/utils/stream.ts`, reject CR/LF (`[\r\n]`) in single-line frame metadata fields (throwing `Error` before writing), support both synchronous and asynchronous `onError` callbacks (`(e: Error, stream) => void | Promise<void>`), ALWAYS call `stream.close()` in a `finally` block, and hold any required `Context` reference in a `WeakMap<ReadableStream, Context>` rather than a strong `Map`.

### Why

- Rejecting `[\r\n]` in `event`, `id`, `retry`, or frame headers stops SSE/line-protocol frame smuggling.
- `finally { stream.close() }` guarantees clients receive EOF even when callbacks or `onError` throw.
- `WeakMap` prevents Bun from destroying `Context` mid-stream without retaining closed streams forever.
- Rejected: requiring `onError` to return a `Promise` or ignoring sync throws — breaks simple error loggers.

### Consequences

- Every streaming helper must test CR/LF rejection, sync + async `onError`, and guaranteed stream closure on thrown errors.

### Reuse

Extend `StreamingApi` from `src/utils/stream.ts` and mirror `SSEStreamingApi`, `run()`, and `contextStash` in `src/helper/streaming/sse.ts`.

- **Scope:** `src/helper/streaming/**`, `src/utils/stream.ts`
- **Tags:** helper, security

---

### [untrusted-key-lookups-guard-prototype-pollution] Untrusted key lookups guard against prototype pollution and inherited properties

### Context

Utilities parsing user-supplied body fields, headers, cookies, query keys, or file extensions routinely index plain JS objects with attacker-controlled strings (`constructor`, `toString`, `__proto__`, `prototype`). Indexing `{}` directly returns inherited `Object.prototype` functions or mutates prototypes.

### Decision

Any utility under `src/utils/` that accumulates or looks up keys derived from untrusted input MUST create accumulator objects with `Object.create(null)`, explicitly skip or reject `__proto__`, `constructor`, and `prototype` keys (including dotted paths like `constructor.prototype`), and check lookups via `Object.hasOwn(map, key)` or strict type guards (`typeof val === 'string'`) instead of truthy `map[key]`.

### Why

- `Object.create(null)` eliminates `Object.prototype` collisions for names like `toString` or `valueOf`.
- Explicitly blocking `constructor` and `prototype` protects nested parsers (`parseBody({ dot: true })`) from prototype pollution.
- Rejected: relying solely on `key in obj` — still returns true for inherited properties on plain objects.

### Consequences

- Tests for untrusted-key utilities must include `toString`, `constructor`, `constructor.prototype`, and `__proto__` inputs.

### Reuse

Follow the `typeof mimeType === 'string'` guard in `src/utils/mime.ts` and the `Object.create(null)` / dangerous-key checks in `src/utils/body.ts`.

- **Scope:** `src/utils/**`, `src/router/**`, `src/helper/**`, `src/validator/**`
- **Tags:** utils, security

---

### [url-and-string-utils-avoid-redos-regex] URL, header, and cookie parsers avoid ReDoS regexes in favor of linear scans

### Context

URL path normalization, `Accept` header parsing, and cookie parsing run on untrusted, attacker-controlled strings on every request. Backtracking regular expressions (especially trailing `+$` quantifiers or nested groups) create ReDoS vulnerabilities and degrade hot-path throughput.

### Decision

Parsing and normalization utilities in `src/utils/` operating on untrusted URLs, headers, or cookies MUST use linear-time index/character loops (`while`, `indexOf`, `slice`, `charCodeAt`) rather than backtracking regular expressions (no nested quantifiers or unbounded trailing-strip regexes like `/\/+$/`), and MUST reject malformed control characters or lone/unclosed quotes explicitly.

### Why

- Linear index loops guarantee $O(n)$ worst-case execution regardless of adversarial input.
- Avoiding regex allocation on hot paths keeps Hono's per-request overhead minimal.
- Rejected: `str.replace(/\/+$/, '')` and complex multi-group header regexes — exhibit quadratic backtracking on crafted strings.

### Consequences

- New string/header/URL parsers in `src/utils/` must be audited for worst-case linear time complexity and tested with pathological inputs (e.g., long repeated delimiters, lone quotes).

### Reuse

Follow the index-based scanning patterns in `src/utils/url.ts` and `src/utils/cookie.ts`.

- **Scope:** `src/utils/url.ts`, `src/utils/cookie.ts`, `src/utils/accept.ts`, `src/utils/**`
- **Tags:** utils, security

---

### [utils-layer-stays-leaf-and-stateless] src/utils/ stays a stateless leaf layer with no upward domain imports

### Context

`src/utils/` is shared by core (`src/hono-base.ts`, `src/context.ts`), middlewares, helpers, routers, JSX, client, and validators. If a utility imports from a higher layer (`middleware`, `adapter`, `router`, `jsx`, `client`, `validator`) or holds mutable request state in module scope, circular dependencies and cross-request leaks appear across the entire framework.

### Decision

Modules under `src/utils/` MUST NOT import from `src/middleware/`, `src/adapter/`, `src/router/`, `src/jsx/`, `src/client/`, or `src/validator/`. Every utility function MUST remain pure/stateless with respect to request lifecycles (no module-level mutable request caches) and rely strictly on Web Standard APIs.

### Why

- Keeping `src/utils/` at the bottom of the dependency DAG guarantees clean tree-shaking for every subpath export (`hono/client`, `hono/tiny`, `hono/utils/*`).
- Stateless utilities are safe under concurrent isolate execution in Cloudflare Workers, Deno, and Bun.
- Rejected: letting `src/utils/` pull in `src/middleware/` helpers — creates circular imports and pulls server code into browser bundles (`hono/client`).

### Consequences

- Any helper shared between two higher layers belongs in `src/utils/` and must depend only on `src/utils/` or root types (`src/types.ts`, `src/http-exception.ts`).

### Reuse

Structure new utilities like `src/utils/buffer.ts` and `src/utils/mime.ts`, exporting pure functions and narrow types.

- **Scope:** `src/utils/**`
- **Tags:** utils, architecture

---

### [validators-parse-by-media-type-and-store-null-proto-maps] Validators match media type without parameters, cache FormData, and use null-prototype maps

### Context

`validator()` extracts `json`, `form`, `query`, `param`, `header`, and `cookie` targets before handing values to schema libraries (Zod, Valibot, etc.). Disagreeing with `parseBody()` on `Content-Type` parameters (`charset=utf-8`), double-reading request streams, or accumulating untrusted form keys into `{}` opens bypasses and prototype pollution.

### Decision

Validators under `src/validator/**` MUST: (1) dispatch body parsing by stripped lowercase media type (`contentType.split(';')[0].trim().toLowerCase()`) so `validator()` and `parseBody()` never disagree, (2) cache parsed `FormData` on `c.req.bodyCache.formData` via `bufferToFormData`, (3) accumulate untrusted form/key-value targets into `Object.create(null)` using `Object.hasOwn`, and (4) throw `HTTPException(400, { message })` on malformed JSON or `FormData` bodies.

### Why

- Matching media type identically to `parseBody()` prevents content-type smuggling where validation skips a body that the handler later parses.
- Caching `bodyCache.formData` avoids `Body already used` errors when multiple validators or handlers read form data.
- `Object.create(null)` + `Object.hasOwn` shields validated form objects from `__proto__`/`toString` collisions.
- Rejected: checking `contentType.startsWith('application/json')` — misses `+json` vendor types (`application/problem+json`) and case variations.

### Consequences

- Any new validation target added to `src/validator/**` must follow null-prototype accumulation and throw `HTTPException(400)` on parse errors.

### Reuse

Follow `getMediaType`, `bufferToFormData`, `Object.create(null)`, and `HTTPException(400)` in `src/validator/validator.ts`.

- **Scope:** `src/validator/**`
- **Tags:** client, security, http

---

### [vary-header-always-appended-never-overwritten] Vary headers are always appended, never overwritten

### Context

Multiple middlewares (CORS, compression, language negotiation, custom API-versioning, caching) condition responses on different request headers. Calling `c.header('Vary', 'Origin')` or `c.res.headers.set('Vary', ...)` erases `Vary` directives set by downstream routes or sibling middlewares, causing CDN cache poisoning.

### Decision

Any middleware whose response varies by a request header (`Origin`, `Accept-Encoding`, `Accept-Language`, `Authorization`, `Access-Control-Request-Headers`, or custom negotiation headers) MUST append via `c.header('Vary', headerName, { append: true })` or `c.res.headers.append('Vary', headerName)` — never `set('Vary', ...)` — and MUST apply the `Vary` header after `await next()` (or directly on early-return preflight responses).

### Why

- `append: true` preserves every `Vary` token emitted by inner handlers and outer middlewares.
- Applying `Vary` after `await next()` ensures downstream `c.res` replacements do not discard the header.
- Rejected: reading, splitting, deduplicating, and calling `set('Vary', ...)` manually unless deduplicating an already-present token — plain `append` avoids clobbering concurrent middlewares.

### Consequences

- Tests for header-dependent middlewares should verify that a pre-existing `Vary` value from a downstream route is preserved alongside the middleware's token.

### Reuse

Follow `c.header('Vary', 'Origin', { append: true })` and `c.res.headers.append('Vary', ...)` in `src/middleware/cors/index.ts`.

- **Scope:** `src/middleware/**`
- **Tags:** middleware, http

---

### [zero-runtime-dependencies-web-standards] Zero runtime dependencies and Web Standards only across src/

### Context

Hono runs identically across Cloudflare Workers, Deno, Bun, Fastly Compute, AWS Lambda, and Node.js. Pulling npm runtime dependencies or Node-only builtins into core, middleware, helpers, utilities, routers, or client breaks edge runtimes and bloats installs.

### Decision

Keep `package.json` free of runtime `dependencies`, use only Web Standard APIs (`Request`, `Response`, `Headers`, `URL`, `crypto.subtle`, `ReadableStream`, `TransformStream`, `TextEncoder`/`TextDecoder`) across `src/`, forbid `node:*` imports outside dedicated runtime adapters (`src/adapter/**`) and `src/middleware/context-storage/**`, and never read `process.env` directly (use `env(c)` from `src/helper/adapter/index.ts`).

### Why

- Edge runtimes (`workerd`, Fastly, Deno Deploy) lack Node globals and Node builtin modules by default.
- Zero runtime dependencies eliminate supply-chain drift and version conflicts for downstream apps.
- Rejected: conditional `require('node:...')` fallbacks inside core or middlewares — breaks static bundlers targeting Workers/browsers.

### Consequences

- Any hashing, signing, encoding, or streaming utility must build on Web Crypto and Web Streams.
- Runtime-specific bindings are injected via `c.env` and accessed through `src/helper/adapter/index.ts`.

### Reuse

Import `env` and `getRuntimeKey` from `src/helper/adapter/index.ts` for runtime-aware configuration; use `src/utils/crypto.ts`, `src/utils/encode.ts`, and `src/utils/stream.ts` instead of Node modules.

- **Scope:** `package.json`, `src/**`
- **Tags:** architecture
