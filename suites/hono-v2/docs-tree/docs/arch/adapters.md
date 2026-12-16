# Runtime Adapters

Covers: `adapters/**`

Adapter package isolation, platform API confinement, header sanitization, multi-value Set-Cookie, and BOM/binary body preservation.

---

### Runtime adapters sanitize non-ASCII headers, keep Set-Cookie multi-valued, and preserve BOM/binary bodies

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

- **Applies to:** `adapters/**`

---

### Runtime adapters stay isolated from each other and confine platform APIs to the boundary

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

- **Applies to:** `adapters/**`

---

### HTTP media types are normalized case-insensitively and dynamic RegExp inputs are escaped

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

- **Applies to:** `src/middleware/**`, `src/client/**`, `src/validator/**`, `src/utils/**`, `adapters/**`
