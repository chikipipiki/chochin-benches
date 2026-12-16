# Leaf Utilities & Security Invariants

Covers: `src/utils/**` (cross-cutting security invariants)

Stateless leaf utils boundary, prototype-pollution guards, ReDoS-free linear parsers, explicit JWT/crypto algorithms, and dynamic regex escaping.

---

### JWT and crypto utilities require explicit algorithms, Web Crypto, and canonical encoding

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

- **Applies to:** `src/utils/jwt/**`, `src/utils/crypto.ts`, `src/utils/encode.ts`

---

### URL, header, and cookie parsers avoid ReDoS regexes in favor of linear scans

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

- **Applies to:** `src/utils/url.ts`, `src/utils/cookie.ts`, `src/utils/accept.ts`, `src/utils/**`

---

### src/utils/ stays a stateless leaf layer with no upward domain imports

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

- **Applies to:** `src/utils/**`
