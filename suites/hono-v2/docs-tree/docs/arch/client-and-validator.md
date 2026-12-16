# RPC Client & Request Validators

Covers: `src/client/**`, `src/validator/**`

Validator media-type dispatch and null-prototype maps, RPC client DetailedError handling, host-override guards, and class-instance preservation.

---

### RPC client response helpers throw DetailedError and stay browser-bundleable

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

- **Applies to:** `src/client/**`

---

### RPC client prevents host override via path params, preserves class instances in merge, and avoids regex slash trimming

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

- **Applies to:** `src/client/**`

---

### Validators match media type without parameters, cache FormData, and use null-prototype maps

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

- **Applies to:** `src/validator/**`
