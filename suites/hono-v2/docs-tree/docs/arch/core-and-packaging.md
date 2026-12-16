# Core Runtime, Request Lifecycle & Packaging

Covers: `src/index.ts`, `src/request.ts`, `src/http-exception.ts`, `package.json`, `jsr.json`, `build/**`

Zero-dependency Web Standards policy, ESM-only exports, request body caching, and HTTPException error contracts.

---

### Package exports are ESM-only without CJS or typesVersions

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

- **Applies to:** `package.json`, `jsr.json`

---

### Zero runtime dependencies and Web Standards only across src/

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

- **Applies to:** `package.json`, `src/**`
