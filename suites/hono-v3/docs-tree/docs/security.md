# Security Engineering Guide

Hono operates directly on the public network edge of APIs, serverless backends, and server-rendered applications. Because framework-level flaws—timing leaks, ReDoS regexes, JWT algorithm confusion, prototype pollution, header smuggling, or cross-request context leaks—cascade to every application built on Hono, security defenses are embedded as structural invariants across core, middlewares, helpers, validators, JSX, the RPC client, and adapters.

This guide documents Hono's threat model, concrete attack scenarios and how Hono defeats them, production hardening guidance, and the PR security checklist.

> **See also:** [Auth & Security Middleware](subsystems/auth-and-security-middleware.md) for configuring `jwt`, `jwk`, `basic-auth`, `bearer-auth`, `cors`, `csrf`, `secure-headers`, `ip-restriction`, `body-limit`, and `timeout`; [Utilities & Internals](utils-and-internals.md) for `src/utils/mime.ts`, `src/utils/filepath.ts`, `src/utils/cookie.ts`, and `src/utils/jwt/`; [Middleware Subsystem](subsystems/middleware.md); [Helpers Subsystem](subsystems/helpers.md); [Runtime Adapters](subsystems/adapters.md); and [Testing Guide](testing.md).

---

## Threat Model for Edge and Serverless Frameworks

Every public Hono deployment faces five persistent classes of adversarial input:

1. **Arbitrary HTTP framing and header crafting:** Attackers control `Content-Type` casing and parameters, non-ASCII header bytes, duplicate headers, `Cookie` syntax, `Origin`, `Host`, `Authorization`, `If-None-Match`, and `Accept*` headers.
2. **Single-isolate concurrency:** Cloudflare Workers, Deno Deploy, Bun, and Node interleave concurrent user requests on one event loop inside a shared module scope. Any mutable global state held across an `await` boundary becomes a cross-tenant data leak.
3. **Strict edge CPU quotas (ReDoS):** Edge isolates often cap CPU time at 10–50 ms per request. A single backtracking regex over attacker-controlled URLs, cookies, headers, or route strings enables trivial Denial of Service.
4. **Object and prototype injection:** Untrusted keys from JSON payloads, multipart/urlencoded forms, query strings, cookies, and file extensions index JavaScript maps on almost every request.
5. **Client-side & forwarding attacks:** Untrusted path parameters in `hono/client` can turn relative URLs into cross-origin requests (SSRF / credential theft), while unstripped hop-by-hop headers in `hono/proxy` break HTTP/1.1 framing.

---

## Cryptography, Web Crypto, and JWT Verification

All cryptographic utilities live in `src/utils/jwt/**`, `src/utils/crypto.ts`, `src/utils/buffer.ts`, and `src/utils/encode.ts`.

### Web Crypto Everywhere

Never import `node:crypto` anywhere inside `src/`. All hashing (`sha256`, `sha384`, `sha512`), HMAC signing/verification, RSA/ECDSA/EdDSA signature verification, and constant-time comparisons build on Web Crypto (`crypto.subtle`) so cryptographic behavior is identical across Cloudflare Workers, Deno, Bun, Fastly Compute, browsers, and Node.js.

### JWT Verification Attacks and Hono's Defenses

JWT verification libraries have suffered repeated critical CVEs from trusting unverified token headers. Consider three classic attacks:

- **Attack 1 — `alg: none` bypass:** Attacker crafts `{"alg":"none","typ":"JWT"}` with an empty signature.
- **Attack 2 — HS256/RS256 key confusion:** Server expects RS256 and passes its public RSA key as the verification secret; attacker re-signs a forged payload using `HS256` with the public key bytes as an HMAC key. If the library trusts the header's `alg` claim, verification succeeds!
- **Attack 3 — Base64url signature malleability:** Attacker flips unused trailing padding bits or adds `=` padding to a valid base64url signature, creating a second distinct token string that passes lenient base64url decoding and bypasses token replay blocklists.

Hono's JWT and crypto utilities (`src/utils/jwt/jwt.ts`, `src/utils/jwt/types.ts`, `src/utils/crypto.ts`, `src/utils/encode.ts`) close all three attack classes structurally:

1. **Explicit caller-supplied algorithm allowlist (`alg`):** Verification MUST require an explicit caller-supplied algorithm (never implicitly trusting an unverified header `alg` when the caller omits it).
2. **Reject `alg: none` and `crit` headers:** Header validation (`isTokenHeader` in `src/utils/jwt/jwt.ts`) MUST reject `alg: none` and reject any token carrying a critical (`crit`) header extension.
3. **Canonical unpadded base64url:** Encode and decode token segments and signatures strictly using canonical unpadded base64url (`encodeBase64Url` / `decodeBase64Url` in `src/utils/encode.ts`).
4. **Typed `Jwt*` error subclasses:** Throw typed error subclasses from `src/utils/jwt/types.ts` (`JwtTokenInvalid`, `JwtTokenExpired`, `JwtTokenNotBefore`, `JwtTokenSignatureMismatched`, `JwtAlgorithmNotImplemented`, etc.) rather than generic `Error`, so middlewares (`hono/jwt`, `hono/jwk`) distinguish expired vs. malformed vs. forged tokens cleanly.

### Constant-Time Secret Comparison

Comparing secrets (passwords, API keys, bearer tokens, HMAC digests) with `===` or `!==` short-circuits on the first differing byte and leaks both length and matching prefix bytes over timing measurements.

Every authentication middleware (`src/middleware/**`, modeled on `src/middleware/basic-auth/index.ts`) MUST:

1. **Use `await timingSafeEqual(a, b)` from `src/utils/buffer.ts`** (never `===`, `!==`, or `node:crypto`'s `timingSafeEqual`). `timingSafeEqual` hashes both inputs with Web Crypto SHA-256 and runs a constant-time bitwise XOR comparison across all bytes, making credential checks `async` and portable across all runtimes.
2. **Compare multiple secret fields concurrently with `Promise.all`:** When checking both username and password, evaluate `Promise.all([timingSafeEqual(...), timingSafeEqual(...)])` before combining booleans so short-circuit `&&` cannot leak which field mismatched.
3. **Validate required secret/verifier options synchronously at factory setup:** Throw `Error` immediately if required secrets or verifiers are missing or non-string so misconfiguration fails at startup.
4. **Reject failures via `HTTPException(401, { res })` with an escaped `WWW-Authenticate` header:** Escape `\` and `"` inside quoted `realm` and challenge parameters to prevent response header injection.

---

## Cookie Security and Name-Bound Signed Cookies

Hono hardens cookies in `src/helper/cookie/**` and `src/utils/cookie.ts` at both the attribute layer and the cryptographic MAC layer.

### Prefix Enforcement (`__Secure-` and `__Host-`)

Because browsers silently drop cookies that violate RFC 6265bis prefix requirements, Hono validates prefixes synchronously at call time:

- **`__Secure-`** requires `secure: true`.
- **`__Host-`** requires `secure: true`, `path: '/'`, and **no** `domain`.
- Cookie names and values are validated against illegal control characters and lone/unclosed quotes to prevent header injection and parser differentials across browsers.

### Defeating Cross-Cookie Replay With `0xFF` Domain Separation

If a server signs only the cookie value (`HMAC(secret, value)`), an attacker holding a valid signed cookie `theme=admin.<sig>` can copy `admin.<sig>` into `role=admin.<sig>` whenever both cookies share the same signing secret. Meanwhile, signing plain UTF-8 `${name}=${value}` risks colliding with legacy Hono v4 plain-string signatures when a v4 value itself contains `=`.

`src/utils/cookie.ts` (`signedData`, `makeSignature`, `verifySignature`, `serializeSigned`, `parseSigned`) eliminates both threats by computing HMAC-SHA256 over:

```text
  signedData(name, value) = [ 0xFF, ...UTF8(name + '=' + value) ]
```

- Including `name` cryptographically binds the MAC to that exact cookie name (and since RFC 6265 forbids `=` in cookie names, `name + '=' + value` is completely unambiguous).
- Prefixing byte `0xFF` (which cannot appear anywhere in valid RFC 3629 UTF-8) guarantees mathematical domain separation from every legacy v4 plain-string signature.

Every cookie signing and verification path MUST pass both cookie `name` and `value` through `signedData`.

---

## Prototype Pollution and Inherited-Property Guards

Plain JavaScript objects (`{}`) inherit properties from `Object.prototype` (`toString`, `valueOf`, `hasOwnProperty`, `constructor`, `__proto__`). Two real vulnerability classes result when untrusted HTTP keys index plain objects directly:

- **Inherited-property hit:** Looking up `mimes['toString']` on a plain lookup object returns `Object.prototype.toString` (truthy!) instead of `undefined`.
- **Prototype pollution:** Nested body parsers like `parseBody({ dot: true })` processing `constructor.prototype.isAdmin=true` mutate `Object.prototype` across the entire isolate if keys are not filtered.

Every utility, router, helper, or validator accumulating or looking up keys derived from untrusted input (`src/utils/**`, `src/router/**`, `src/helper/**`, `src/validator/**`) MUST enforce three guards:

1. **Allocate accumulators with `Object.create(null)`** (see `src/utils/body.ts` and `src/validator/validator.ts`).
2. **Explicitly skip or reject `__proto__`, `constructor`, and `prototype` keys**—including every segment of dotted paths such as `constructor.prototype`.
3. **Check lookups with `Object.hasOwn(map, key)` or strict type guards (`typeof mimeType === 'string'` in `src/utils/mime.ts`)**—never truthy `map[key]` or `key in map` (`key in obj` still returns `true` for inherited properties!).

In `src/utils/mime.ts`, `getMimeType` additionally restricts matching to the trailing alphanumeric extension (`/\.([a-zA-Z0-9]+?)$/`), lowercases it, and ensures textual/HTML/CSS/JS/XML/XHTML/SVG types emit `; charset=utf-8` (preventing browser charset-sniffing quirks and mojibake) while keeping binary types and `application/json` free of charset parameters. See [Utilities & Internals](utils-and-internals.md#deep-dive-srcutilsmimets-curated-mime-lookup--extension-resolution).

```ts
// Safe accumulator & lookup patterns:
const acc: Record<string, unknown> = Object.create(null)
if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
  continue
}
if (Object.hasOwn(acc, key)) {
  // handle duplicate key safely
}
```

---

## Avoiding ReDoS (Catastrophic Backtracking)

Regular expressions with nested quantifiers, ambiguous alternations, or unbounded trailing strips like `str.replace(/\/+$/, '')` degrade quadratically or exponentially on crafted inputs (for example, `'/' + 'a'.repeat(50000)` or `'/' + '/'.repeat(50000) + '!'`).

Across `src/utils/url.ts`, `src/utils/cookie.ts`, `src/utils/accept.ts`, `src/client/utils.ts`, and `src/router/**`:

- **Use linear-time character/index scans (`while`, `indexOf`, `slice`, `charCodeAt`)** guaranteeing $O(n)$ worst-case execution and zero per-request `RegExp` allocation.
- **Trim trailing slashes with a backward loop, never `/\/+$/`:**
  ```ts
  let end = str.length
  while (end > 0 && str.charCodeAt(end - 1) === 47) {
    end--
  }
  return str.slice(0, end)
  ```
- **Reject malformed syntax explicitly:** Reject illegal control characters and lone/unclosed quotes in cookie and header parsers up front.
- **Keep fast-router pattern validation compact and linear:** Reject unsupported regex constructs conservatively in `RegExpRouter` and `PatternRouter` via linear checks instead of complex stateful parsers, letting `SmartRouter` delegate safely to `TrieRouter`.

---

## Case-Insensitive HTTP Media Types and Escaped Dynamic `RegExp`

### Content-Type Normalization and Smuggling Prevention

RFC 9110 defines HTTP media types and parameters as case-insensitive (`Application/JSON; charset=utf-8`, `Multipart/Form-Data; boundary=---`). Comparing raw `Content-Type` strings with case-sensitive checks or naive `startsWith('multipart/form-data')` causes two serious issues:

- Valid mixed-case headers are misclassified or skipped (opening content-type smuggling gaps where `validator()` skips a body that `parseBody()` later parses).
- Prefix checks (`startsWith('application/json')`) miss `+json` vendor types (`application/problem+json`) while over-matching prefix collisions (`multipart/form-data-evil`).

Across `src/middleware/**`, `src/validator/**`, `src/utils/**`, and `adapters/**`, ALWAYS strip parameters and lowercase before matching:

```ts
const mediaType = contentType.split(';')[0].trim().toLowerCase()
```

Follow `c.req.header('content-type')?.split(';')[0].trim().toLowerCase()` in `src/middleware/method-override/index.ts` and `getMediaType` in `src/validator/validator.ts`.

### Escaping Dynamic `RegExp` Inputs

Whenever code builds `new RegExp(...)` from a dynamic key, route parameter name, or user-supplied identifier (such as `replaceUrlParam` in `src/client/utils.ts`), escape all regex metacharacters first:

```ts
const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
```

Unescaped parameter names containing `.`, `+`, `*`, `$`, `(`, or `\` corrupt URL substitution and open regex-injection vulnerabilities.

---

## Static Asset Path Traversal and Root-Escape Defenses (`src/utils/filepath.ts`)

Static file middlewares (`hono/serve-static`), SSG (`hono/ssg`), and runtime adapters (`adapters/cloudflare-workers`, `adapters/cloudflare-pages`, `adapters/bun`, `adapters/deno`) translate untrusted request URLs into filesystem or static-bucket asset keys. Two recurring vulnerabilities arise when path normalization is hand-rolled:

1. **Parent-directory traversal (`..` and Windows `\`):** Payloads like `/assets/../../etc/passwd` or `..\secret.env` escape the configured asset root, especially when Windows backslash separators are left unnormalized before POSIX checks.
2. **Relative-root escape via double slashes (`//etc/passwd`):** When `root` is relative (or empty `''`), stripping only a single leading `/` from `//etc/passwd` leaves `/etc/passwd`, causing downstream filesystem APIs to read from the host filesystem root instead of inside `root`.

Hono centralizes pure, OS-independent path normalization inside `src/utils/filepath.ts` (`getFilePath` and `getFilePathWithoutDefaultDocument`, with zero `node:path` or `new URL()` usage):

- Rejects any `..` segment (`/(?:^|[\/\\])\.\.(?:$|[\/\\])/`) by returning `undefined`.
- Normalizes all `\` separators to `/` and strips leading `./` or `/` cleanly when joining with `root`.
- Returns `undefined` if `root` is relative (`root[0] !== '/'`) yet the resolved path starts with `/` (`path[0] === '/'`).
- Forces every caller to check for `undefined` and fail closed (not-found) before executing any file I/O or KV manifest lookup.

See [Utilities & Internals](utils-and-internals.md#deep-dive-srcutilsfilepathts-portable-asset-path-normalization--traversal-rejection) and [Runtime Adapters](subsystems/adapters.md) for the full normalization table and adapter wiring.

---

## Protocol & Boundary Defenses Across Subsystems

| Attack Vector | Subsystem & Defense | Reference |
|---|---|---|
| XSS via JSX or `html` templates | HTML-escape `& < > ' "` by default via `escapeToBuffer` / `stringBufferToString`; bypass ONLY via `raw()` (`HtmlEscapedString` `isEscaped === true`); traverse only `Array.isArray` children | [docs/subsystems/jsx.md](subsystems/jsx.md) |
| Cross-request SSR data leak | Isolate async `Context.Provider` values per render tree (`WeakMap` / tree snapshots) across `await` boundaries | [docs/subsystems/jsx.md](subsystems/jsx.md) |
| Static path traversal & relative-root escape | Normalize `\` to `/`, reject `..` segments and `root[0] !== '/' && path[0] === '/'` via `src/utils/filepath.ts`; fail closed on `undefined` | [docs/utils-and-internals.md](utils-and-internals.md) |
| Reverse proxy request smuggling / SNI mismatch | Strip RFC hop-by-hop headers (`connection`, `keep-alive`, `proxy-authenticate`, `proxy-authorization`, `te`, `trailer`, `transfer-encoding`, `upgrade`); never forward incoming `host` verbatim to a different upstream | [docs/subsystems/helpers.md](subsystems/helpers.md) |
| SSE / line-stream frame smuggling | Reject CR/LF (`[\r\n]`) in single-line metadata (`event`, `id`, `retry`, frame headers) before writing; always `stream.close()` in `finally` | [docs/subsystems/streaming-and-websockets.md](subsystems/streaming-and-websockets.md) |
| RPC client SSRF / host override | Prevent non-network-path URLs from becoming protocol-relative (`//...` or `/\...`) after `replaceUrlParam` | [docs/subsystems/client-and-validator.md](subsystems/client-and-validator.md) |
| Auth bypass, CSRF, & oversized streams | Constant-time `timingSafeEqual`, explicit JWT `alg`, `Origin`/`Sec-Fetch-Site` CSRF validation, streaming `bodyLimit` | [docs/subsystems/auth-and-security-middleware.md](subsystems/auth-and-security-middleware.md) |
| CDN cache poisoning | Always append `Vary` headers (`append: true`) after `await next()`, never `set('Vary', ...)`; retain `RETAINED_304_HEADERS` on `304` | [docs/subsystems/caching-and-compression.md](subsystems/caching-and-compression.md) |
| Cloud event header crash / `Set-Cookie` corruption | Sanitize non-ASCII headers (`[^\x00-\x7F]`) before `Headers`; keep multi-valued `Set-Cookie` distinct via `getSetCookie()`; preserve exact binary & UTF-8 BOM (`ignoreBOM: true`) bodies | [docs/subsystems/adapters.md](subsystems/adapters.md), [docs/subsystems/edge-adapters.md](subsystems/edge-adapters.md) |
| Route-pattern ReDoS / parser differentials | Linear-time scanning and conservative `UnsupportedPathError(path)` rejection in fast routers with `SmartRouter` fallback to `TrieRouter` | [docs/subsystems/routers.md](subsystems/routers.md) |
| Middleware error swallowing | Fatal rejections throw `HTTPException` (`src/http-exception.ts`) so `app.onError` audits and formats every rejection | [docs/subsystems/middleware.md](subsystems/middleware.md), [docs/guides/writing-middleware.md](guides/writing-middleware.md) |

---

## Production Hardening Guide for Hono Applications

Applications built with Hono should combine built-in security middlewares deliberately (see [Auth & Security Middleware](subsystems/auth-and-security-middleware.md) for full configuration references and edge cases):

- **`secureHeaders()` (`hono/secure-headers`):** Sets sensible defaults for `X-Content-Type-Options: nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Cross-Origin-Opener-Policy`, and optional `Content-Security-Policy` / HSTS.
- **`csrf()` (`hono/csrf`):** Validates `Origin` and `Sec-Fetch-Site` on state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) for cookie-authenticated web apps.
- **`cors()` (`hono/cors`):** Use explicit origin allowlists (never reflect arbitrary `Origin` headers with `credentials: true`); register before auth middlewares so `401` responses include CORS headers.
- **`bodyLimit()` (`hono/body-limit`) & `timeout()` (`hono/timeout`):** Cap request payload sizes and handler execution times at the outer edge.
- **Explicit `app.onError`:** Never return raw internal `err.stack` or SQL error strings to public HTTP clients; log detailed errors server-side and return sanitized JSON/text responses.

---

## Security Review Checklist for Contributors

- [ ] Secrets/tokens compared exclusively with `await timingSafeEqual` (and `Promise.all` for multiple fields).
- [ ] JWT/crypto utilities use Web Crypto (`crypto.subtle`), explicit `alg`, canonical unpadded base64url, reject `alg: none` & `crit`, and throw typed `Jwt*` errors.
- [ ] Untrusted-key maps use `Object.create(null)`, filter `__proto__`/`constructor`/`prototype` (including dotted paths), and check lookups with `Object.hasOwn` or strict type guards.
- [ ] Parsers over untrusted strings use linear scans (no `/\/+$/` or nested quantifiers) and reject control chars & lone quotes.
- [ ] `Content-Type` comparisons use `.split(';')[0].trim().toLowerCase()`; dynamic `RegExp` inputs escape metacharacters; MIME lookups go through `src/utils/mime.ts` (`getMimeType` / `getExtension`).
- [ ] Static asset path mappings use `getFilePath` / `getFilePathWithoutDefaultDocument` (`src/utils/filepath.ts`) and fail closed when `undefined` is returned.
- [ ] Negative regression tests added for every security invariant touched.


---

## Side-by-Side Defensive Code Patterns

When reviewing PRs in Hono, compare proposed changes against these eight recurring "Vulnerable vs. Safe" idioms:

### 1. Secret Comparison in Auth Middlewares
```ts
// VULNERABLE: short-circuit === leaks prefix length and which field failed
if (inputUser === expectedUser && inputPass === expectedPass) { ... }

// SAFE: constant-time Web Crypto SHA-256 + XOR via Promise.all
const [userOk, passOk] = await Promise.all([
  timingSafeEqual(inputUser, expectedUser),
  timingSafeEqual(inputPass, expectedPass),
])
if (userOk && passOk) { ... }
```

### 2. JWT Algorithm Allowlist and Canonical Decoding
```ts
// VULNERABLE: trusting unverified header `alg` or lenient base64url
const header = JSON.parse(atob(parts[0]))
await verifyWithAlg(token, secret, header.alg) // allows alg: "none" / HS256 confusion!

// SAFE: caller-supplied explicit `alg`, isTokenHeader rejects `alg: none` & `crit`,
//       canonical unpadded decodeBase64Url, throws typed Jwt* subclasses
await verify(token, secret, 'HS256')
```

### 3. Untrusted Object Accumulation and Lookup
```ts
// VULNERABLE: plain object collides with `toString` / `constructor` / `__proto__`
const map: Record<string, string> = {}
if (ext in mimes) return mimes[ext] // ext === 'toString' returns Function!

// SAFE: null-prototype accumulator + dangerous-key filter + Object.hasOwn / typeof
const acc: Record<string, unknown> = Object.create(null)
if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue
const mimeType = mimes[ext]
return typeof mimeType === 'string' ? mimeType : undefined
```

### 4. Linear Trailing-Slash Removal (No ReDoS)
```ts
// VULNERABLE: backtracking regex on crafted input
const trimmed = path.replace(/\/+$/, '')

// SAFE: guaranteed O(n) backward scan
let end = path.length
while (end > 1 && path.charCodeAt(end - 1) === 47) {
  end--
}
const trimmed = path.slice(0, end)
```

### 5. Case-Insensitive `Content-Type` Inspection
```ts
// VULNERABLE: fails on `Application/JSON; charset=utf-8` and misses `+json`
if (contentType.startsWith('application/json')) { ... }

// SAFE: strip parameters, trim, lowercase before matching
const mediaType = contentType.split(';')[0].trim().toLowerCase()
if (mediaType === 'application/json' || mediaType.endsWith('+json')) { ... }
```

### 6. Escaping Dynamic `RegExp` Inputs
```ts
// VULNERABLE: param name containing `.` or `+` corrupts regex
new RegExp(`/:${paramName}`)

// SAFE: escape all regex metacharacters before constructing RegExp
const escaped = paramName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
new RegExp(`/:${escaped}`)
```

### 7. Name-Bound Signed Cookies (`0xFF` Domain Separator)
```ts
// VULNERABLE: signing value alone permits copying `a=val.sig` into `b=val.sig`
const mac = await hmacSha256(secret, value)

// SAFE: signedData(name, value) prefixes 0xFF + UTF8(name + '=' + value)
const mac = await makeSignature(signedData(name, value), secret)
```

### 8. Static Asset Path Normalization and Traversal Rejection
```ts
// VULNERABLE: single leading-slash strip misses `//etc/passwd` and Windows `..\`
const path = `${root}/${filename.replace(/^\//, '')}`

// SAFE: src/utils/filepath.ts rejects `..`, normalizes `\`, blocks relative-root escapes
const assetPath = getFilePath({ filename, root })
if (!assetPath) {
  return undefined // fail closed as not-found before any I/O
}
```

---

## Hardening Recipes: Web Apps vs. JSON APIs

### Browser-Facing SSR / Cookie-Authenticated Web App
- Use `__Host-` prefixed cookies (`secure: true`, `path: '/'`, `httpOnly: true`, `sameSite: 'Lax'`, no `domain`) with `setSignedCookie` / `getSignedCookie` so cookies are bound by name and cannot be downgraded or overwritten by subdomains.
- Enable `csrf({ origin: 'https://app.example.com' })` on state-changing routes (`POST`, `PUT`, `PATCH`, `DELETE`).
- Enable `secureHeaders({ contentSecurityPolicy: { ... } })` so `X-Content-Type-Options: nosniff` prevents MIME sniffing on static or user-uploaded assets, and never pass user input to `raw()` in JSX.
- Serve static assets through `hono/serve-static` (backed by `src/utils/filepath.ts` and `src/utils/mime.ts`) rather than custom path joins or ad-hoc extension maps.
- Always isolate per-request user/tenant data inside `Context.Provider` rather than module-level variables during async SSR.

### Public JSON / Edge API
- Register `cors({ origin: ['https://app.example.com'] })` *before* `jwt()` / `bearerAuth()` so `401`/`403` error responses include proper `Access-Control-Allow-Origin` and appended `Vary: Origin`.
- Enforce `bodyLimit({ maxSize: 1024 * 1024 })` and `timeout(15_000)` at the outer edge to cap streamed chunked payloads and handler wall-clock time.
- Validate all incoming payloads via `validator()` (or `@hono/zod-validator`), relying on stripped lowercase media-type matching, null-prototype maps, `HTTPException(400)`, and a global `app.onError` handler that sanitizes unexpected `500` errors.

### Reverse Proxy / API Gateway
- Forward upstream requests via `proxy()` (`hono/proxy`) so RFC 9110 hop-by-hop headers are stripped and incoming `Host` headers are not leaked verbatim to different upstreams.
- Restrict downstream RPC calls in `hono/client` to validated route parameters (`replaceUrlParam` blocks protocol-relative `//` and `/\` host overrides) and handle non-`ok` responses with `DetailedError`.
- On AWS Lambda / Lambda@Edge, keep non-ASCII header sanitization, multi-valued `getSetCookie()`, and `{ ignoreBOM: true }` UTF-8 decoding intact at the adapter boundary.
- When combining `cors()`, `etag()`, and `compress()` behind a shared CDN, verify every header-varying middleware appends to `Vary` (`append: true`) after `await next()` so cached variants cannot leak across origins or encodings (see [Caching & Compression](subsystems/caching-and-compression.md)).
- When serving static sites or SPAs with `serveStatic` or `toSSG`, rely on `src/utils/filepath.ts` and `src/utils/mime.ts` directly and test `../`, `..\`, and `//etc/passwd` traversal payloads against your deployed route prefix.
- Keep `app.onError` as the single centralized audit boundary for `HTTPException` rejections (400/401/403/413/504) so security telemetry captures every blocked request uniformly.


---

## Cryptographic Algorithm Support Matrix (`src/utils/jwt/`)

All algorithms implemented in `src/utils/jwt/` execute strictly through Web Crypto (`crypto.subtle`) and require an explicit caller-supplied `alg` parameter during verification:

| Algorithm Family | `alg` Identifiers | Key Material | Notes |
|---|---|---|---|
| **HMAC (Symmetric)** | `HS256`, `HS384`, `HS512` | Shared secret string or `CryptoKey` / `JsonWebKey` | Never pass an asymmetric public key as an `HS*` secret; explicit `alg` blocks key-confusion attacks |
| **RSASSA-PKCS1-v1_5** | `RS256`, `RS384`, `RS512` | RSA public/private `CryptoKey` or `JsonWebKey` | Verified via `crypto.subtle.verify({ name: 'RSASSA-PKCS1-v1_5' }, ...)` |
| **RSA-PSS** | `PS256`, `PS384`, `PS512` | RSA-PSS `CryptoKey` or `JsonWebKey` | Salt length matches hash digest length |
| **ECDSA** | `ES256`, `ES384`, `ES512` | P-256 / P-384 / P-521 `CryptoKey` or `JsonWebKey` | Uses canonical IEEE P1363 raw `(r || s)` signature encoding |
| **EdDSA** | `EdDSA` | Ed25519 `CryptoKey` or `JsonWebKey` | Supported on runtimes with Web Crypto Ed25519 |
| **Rejected Unconditionally** | `none`, unknown strings, any token with `crit` header | — | Rejected by `isTokenHeader` with typed `Jwt*` errors |

---

## Error Information Leakage and HTTP Status Hygiene

Security bugs often arise not from authentication bypasses, but from leaking internal details in error responses or mishandling edge-case status codes:

1. **Separate internal cause from public response in `HTTPException`:**
   `new HTTPException(status, { message, cause, res })` allows attaching an internal `cause` (for server-side structured logging inside `app.onError`) while keeping the public `Response` concise and free of stack traces, SQL errors, or secret material.
2. **Never distinguish "user does not exist" vs. "wrong password" in timing or status codes:**
   Use `Promise.all` with `timingSafeEqual` for multi-field credentials and return a uniform `401 Unauthorized` `HTTPException` with an escaped `WWW-Authenticate` header.
3. **Avoid leaking sensitive tokens in URLs or logs:**
   Prefer `Authorization` headers or `__Host-` `HttpOnly` cookies over query-string tokens (which appear in CDN/proxy access logs and `Referer` headers).
4. **Sanitize `app.onError` fallbacks:**
   In production, ensure custom `app.onError` handlers log `err` internally and return generic `500 Internal Server Error` bodies for non-`HTTPException` errors rather than echoing `err.message` or `err.stack` back to clients.

---

## Cross-Layer `Content-Type`, MIME Charset, and Static Asset Security

Static file serving and request parsing span `src/utils/filepath.ts`, `src/utils/mime.ts`, `src/middleware/serve-static/`, `src/middleware/secure-headers/`, `src/validator/`, and `adapters/**`. Defense-in-depth relies on all four layers agreeing on exact invariants:

| Layer | Security Guarantee | Failure Mode Prevented |
|---|---|---|
| **Path normalization (`src/utils/filepath.ts`)** | Rejects `..` segments (`/(?:^|[\/\\])\.\.(?:$|[\/\\])/`), converts `\` → `/`, and rejects `root[0] !== '/' && path[0] === '/'` with `undefined` | Directory traversal (`../`, `..\`) and double-slash root escapes (`//etc/passwd`) |
| **MIME resolution (`src/utils/mime.ts`)** | Matches trailing alphanumeric extension only, requires `typeof mimeType === 'string'`, appends `; charset=utf-8` on textual/HTML/CSS/JS/XML/XHTML/SVG types, omits `charset` on binary & `application/json` | Inherited `Object.prototype` collisions (`file.toString`), browser charset-sniffing/mojibake, strict JSON parser breakage |
| **Response sniffing guard (`hono/secure-headers`)** | Emits `X-Content-Type-Options: nosniff` alongside explicit `Content-Type` headers | Browsers sniffing uploaded text/binary files as executable `text/html` or JavaScript |
| **Media-type classification (`validator`, `body`, `adapters`)** | Strips parameters and lowercases via `.split(';')[0].trim().toLowerCase()` before branching | Content-type smuggling differentials between validator, body parser, and gateway adapters |

---

## Runtime Adapter & Multi-Tenant Isolate Hardening Checklist

When deploying Hono across multi-tenant edge isolates or authoring a standalone adapter under `adapters/<platform>/` (see [Runtime Adapters](subsystems/adapters.md), [Edge Adapters](subsystems/edge-adapters.md), and [Writing Adapters](guides/writing-adapters.md)):

1. **Sanitize non-ASCII incoming headers before `new Headers()`:** Strip `[^\x00-\x7F]` at cloud gateway boundaries so malformed client headers cannot crash the isolate before `app.onError` runs.
2. **Never collapse `Set-Cookie` headers:** Always extract cookies via `res.headers.getSetCookie()` so `Expires=Wed, 21 Oct ...` dates cannot corrupt or merge session cookies across browsers.
3. **Preserve exact bytes across binary and BOM-prefixed text:** Base64-encode binary/compressed payloads and decode UTF-8 text with `new TextDecoder('utf-8', { ignoreBOM: true })`.
4. **Never share mutable request state at module scope:** Keep `src/utils/**` stateless, read runtime bindings via `env(c)` (never `process.env`), pin streaming `Context` references in a `WeakMap`, and isolate async JSX `Context.Provider` state per render tree.

---

## Security Regression Test Matrix

Every PR modifying security-sensitive code in `src/` or `adapters/` should pair its implementation with negative tests verifying the exact attack payloads blocked (see [Testing Guide](testing.md)):

| Security Area | Minimum Negative Payloads to Assert | Primary Test Locations |
|---|---|---|
| **Auth & JWT** | Wrong password/token, missing secret at init, `alg: "none"`, `crit` header, padded/malleable base64url, unescaped `realm` quotes | `src/middleware/basic-auth/`, `src/middleware/jwt/`, `src/utils/jwt/` |
| **Cookies** | `__Secure-` without `secure`, `__Host-` with `domain` or non-`/` path, control chars & lone quotes, cross-cookie signed replay (`a=val.sig` → `b=val.sig`) | `src/utils/cookie.test.ts`, `src/helper/cookie/` |
| **Prototype & Body Parsing** | `__proto__`, `constructor`, `prototype`, `constructor.prototype.x`, `toString`, `valueOf` across `parseBody`, `validator`, and `getMimeType` | `src/utils/body.test.ts`, `src/utils/mime.test.ts`, `src/validator/` |
| **Static Paths & MIME** | `../secret`, `..\secret`, `//etc/passwd` under relative `root`, mixed-case `.MJS`/`.HTML`, `Text/HTML; charset=UTF-8` in `getExtension` | `src/utils/filepath.test.ts`, `src/utils/mime.test.ts`, `src/middleware/serve-static/` |
| **Streaming, Proxy & Client** | `\r`/`\n` in SSE `event`/`id`, RFC hop-by-hop headers & upstream `host`, `//evil.com` & `/\evil.com` in `replaceUrlParam`, non-ASCII headers in adapters | `src/helper/streaming/`, `src/helper/proxy/`, `src/client/`, `adapters/*/` |

---

## Zero-Dependency Supply-Chain Policy

Because `package.json` ships with **zero runtime `dependencies`**, Hono applications inherit zero transitive npm runtime packages from the framework itself. Contributors MUST NOT add runtime `dependencies` to `package.json` for convenience parsers, crypto libraries, or URL/cookie utilities—implement narrow, auditable Web-Standard primitives under `src/utils/` instead and back them with targeted security regression tests.
