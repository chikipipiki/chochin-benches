# Architecture Overview

Hono is organized into independent Web Standards layers (`src/` core, routers, middleware, helpers, client, validator, JSX, and leaf utils) plus isolated runtime adapter packages under `adapters/`.

## Subsystem Design Guides

Consult the guide(s) covering the subsystems you are changing:

- **[Core Runtime, Request Lifecycle & Packaging](arch/core-and-packaging.md)** (`src/index.ts`, `src/request.ts`, `src/http-exception.ts`, `package.json`, `jsr.json`, `build/**`) — Zero-dependency Web Standards policy, ESM-only exports, request body caching, and HTTPException error contracts.
- **[Routers & Path Matching](arch/routers.md)** (`src/router/**`, `src/router.ts`) — Router interface contract, SmartRouter fallback, compiled router freezing, zero-alloc match tuples, and uniform pattern validation.
- **[Built-In Middlewares](arch/middleware.md)** (`src/middleware/**`, `build/dts-plugins.ts`) — Middleware isolation and naming, response-transform HEAD/status guards, Vary header appending, auth timing-safe checks, and Deno/NodeNext module augmentation.
- **[Helpers (Cookie, Proxy, Streaming, Adapter Env)](arch/helpers.md)** (`src/helper/**`) — Runtime detection/env access, signed cookie MAC binding, cookie prefix enforcement, proxy hop-by-hop stripping, and streaming frame cleanup.
- **[RPC Client & Request Validators](arch/client-and-validator.md)** (`src/client/**`, `src/validator/**`) — Validator media-type dispatch and null-prototype maps, RPC client DetailedError handling, host-override guards, and class-instance preservation.
- **[JSX SSR & DOM Rendering](arch/jsx.md)** (`src/jsx/**`) — Default HTML escaping with raw() sentinels and async provider context isolation.
- **[Runtime Adapters](arch/adapters.md)** (`adapters/**`) — Adapter package isolation, platform API confinement, header sanitization, multi-value Set-Cookie, and BOM/binary body preservation.
- **[Leaf Utilities & Security Invariants](arch/utils-and-security.md)** (`src/utils/**` (cross-cutting security invariants)) — Stateless leaf utils boundary, prototype-pollution guards, ReDoS-free linear parsers, explicit JWT/crypto algorithms, and dynamic regex escaping.
