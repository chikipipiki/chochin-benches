# Hono — Repository Guide

Hono is a zero-dependency TypeScript web framework built on Web Standards. It runs unchanged across Cloudflare Workers, Deno, Bun, Fastly Compute, AWS Lambda, Lambda@Edge, Vercel, Netlify, Service Workers, and Node.js, shipping as an ESM-only v5 package with 70+ tree-shakable subpath exports and standalone `@hono/*` runtime adapter packages.

## Directory Layout

- `src/` — Core framework (`hono-base.ts`, `context.ts`, `request.ts`, `router.ts`, `http-exception.ts`, `compose.ts`, `preset/`):
  - `src/router/` — Router implementations (`reg-exp-router`, `trie-router`, `linear-router`, `pattern-router`, `smart-router`)
  - `src/middleware/` — Built-in middlewares (`jwt`, `jwk`, `cors`, `etag`, `serve-static`, `timing`, `compress`, `basic-auth`, etc.)
  - `src/helper/` — Helpers (`cookie`, `proxy`, `ssg`, `streaming`, `adapter`, `html`, `handler`, `websocket`, `factory`, `testing`, `dev`, `css`, `accepts`, `conninfo`, `route`)
  - `src/client/` — Typed RPC client (`hc`)
  - `src/validator/` — Request validation middleware (`validator`)
  - `src/jsx/` — JSX SSR, streaming (`Suspense` / `renderToReadableStream`), `Context`, and DOM renderer (`hono/jsx/dom`)
  - `src/utils/` — Leaf stateless utilities (`cookie`, `html`, `url`, `crypto`, `encode`, `mime`, `filepath`, `body`, `buffer`, `stream`, `accept`, `headers`, `jwt`, `types`)
- `adapters/` — Standalone runtime adapter packages (`ant`, `aws-lambda`, `bun`, `cloudflare-pages`, `cloudflare-workers`, `deno`, `lambda-edge`, `netlify`, `service-worker`, `vercel`)
- `build/` — Build scripts, `.d.ts` emit plugins (`build/dts-plugins.ts`), and declaration-emit fixtures (`build/fixtures/`, `build/declaration-emit.test.ts`)

## Commands

- **Run unit tests (single file or folder):**
  ```sh
  ./node_modules/.bin/vitest run --config vitest.local.mjs <path-to-test-file>
  ```
- **Type-check:**
  ```sh
  ./node_modules/.bin/tsc -p tsconfig.json --noEmit --skipLibCheck
  ```
- **Run a quick TypeScript check script:**
  ```sh
  ./node_modules/.bin/tsx <script.ts>
  ```
- **Type-check a standalone runtime adapter package (when workspace packages are linked):**
  ```sh
  ./node_modules/.bin/tsc -p adapters/<platform>/tsconfig.json --noEmit
  ```

## Repository Conventions

- **Zero runtime dependencies & Web Standards only:** Keep `package.json` free of runtime `dependencies` and rely exclusively on Web Standard APIs (`Request`, `Response`, `Headers`, `URL`, `crypto.subtle`, `ReadableStream`, `TransformStream`, `TextEncoder`/`TextDecoder`) across `src/`. Never import `node:*` in `src/` outside `src/middleware/context-storage/**`, and never read `process.env` directly—use `env(c)` and `getRuntimeKey()` from `src/helper/adapter/index.ts`.
- **ESM-only v5 packaging:** Subpaths live at `src/<domain>/<name>/index.ts` with a leading `/** @module ... */` JSDoc block and declare ESM-only `types` + `default` entries in `package.json` `exports` (mirrored in `jsr.json` when published to JSR). Do not re-add CommonJS `require` entries or `typesVersions`.
- **Clean dependency boundaries:** `src/utils/` stays stateless and leaf with zero upward domain imports; routers depend only on `src/router.ts` and `src/utils/`; built-in middlewares never import sibling middlewares; standalone adapter packages never import sibling adapters; `src/client/` imports only root types and `src/utils/`.
- **Consistent error handling:** Throw synchronous `Error` on factory/setup misconfiguration; throw `HTTPException` (`src/http-exception.ts`) for fatal request rejections in middlewares and validators so `app.onError` sees them; throw `DetailedError` (`src/client/fetch-result-please.ts`) in RPC client unwrapping helpers.
- **Security & static-asset defaults:** Compare secrets with `await timingSafeEqual` (`src/utils/buffer.ts`); enforce explicit JWT `alg` and canonical base64url; normalize `Content-Type` via `.split(';')[0].trim().toLowerCase()`; guard untrusted-key maps with `Object.create(null)` + `Object.hasOwn`; route static path/MIME resolution through `src/utils/filepath.ts` and `src/utils/mime.ts`.
- **Stream & isolate safety:** Close streaming helpers inside `finally`, cancel replaced response streams (`await res.body?.cancel()`), pin streaming `Context` via `WeakMap`, and never hold mutable request state at module scope across `await`.

## Documentation Map

Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the system design, request lifecycle, presets, and runtime compatibility matrix, then consult the guide relevant to your work:

### Core Architecture & Engineering Guides
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — System architecture, request/response lifecycle, presets (`hono`, `hono/tiny`, `hono/quick`), runtime compatibility matrix, and v4→v5 structural evolution
- [docs/utils-and-internals.md](docs/utils-and-internals.md) — `src/utils/` module inventory (`url`, `mime`, `filepath`, `body`, `cookie`, `headers`, `buffer`, `encode`, `stream`, `html`, `jwt`), `HonoBase`/`Context` internals, and `HonoRequest` body-caching mechanics
- [docs/security.md](docs/security.md) — Threat model, Web Crypto & JWT verification, timing-safe auth, cookie signing, prototype pollution, ReDoS prevention, filepath traversal defenses, and header/regex hygiene
- [docs/build-and-packaging.md](docs/build-and-packaging.md) — ESM-only subpath exports, npm vs JSR publishing, `.d.ts` module-augmentation emit, and bundle-size discipline
- [docs/testing.md](docs/testing.md) — Vitest & TypeScript workflows, cross-router matrices, debugging recipes, and per-subsystem regression checklists

### Contributor Guides
- [docs/guides/request-lifecycle.md](docs/guides/request-lifecycle.md) — End-to-end walkthrough of request dispatch, router matching, `compose` onion execution, `Context` finalization, and error recovery
- [docs/guides/writing-middleware.md](docs/guides/writing-middleware.md) — Practical guide to authoring, typing, augmenting, testing, and packaging built-in and custom Hono middlewares
- [docs/guides/writing-adapters.md](docs/guides/writing-adapters.md) — Practical guide to implementing standalone `@hono/*` runtime adapters, boundary translation, static serving, and ambient types

### Subsystem Guides
- [docs/subsystems/routers.md](docs/subsystems/routers.md) — Router algorithms (`RegExpRouter`, `TrieRouter`, `SmartRouter`, `PatternRouter`, `LinearRouter`), `Router<T>` contract, `Result<T>` tuples, lazy freeze, and pattern validation
- [docs/subsystems/middleware.md](docs/subsystems/middleware.md) — Onion-model execution (`compose`), middleware isolation & naming, `HTTPException`, auth & `timingSafeEqual`, response transforms (`HEAD`/`204`/`304`), `Vary`, and module augmentation
- [docs/subsystems/auth-and-security-middleware.md](docs/subsystems/auth-and-security-middleware.md) — Deep dive on `basic-auth`, `bearer-auth`, `jwt`, `jwk`, `cors`, `csrf`, `secure-headers`, `ip-restriction`, `body-limit`, and `timeout`
- [docs/subsystems/caching-and-compression.md](docs/subsystems/caching-and-compression.md) — Deep dive on `etag`, `compress`, `cache`, `serve-static`, conditional `304`/`HEAD` handling, and `Vary` composition
- [docs/subsystems/helpers.md](docs/subsystems/helpers.md) — Runtime detection (`env`/`getRuntimeKey`), cookies & `0xFF` name-bound signing, proxy hop-by-hop stripping, streaming/SSE, WebSockets, and SSG
- [docs/subsystems/streaming-and-websockets.md](docs/subsystems/streaming-and-websockets.md) — Deep dive on `stream`, `streamText`, `streamSSE`, `hono/websocket`, `hono/css`, backpressure, and long-lived connection cleanup
- [docs/subsystems/client-and-validator.md](docs/subsystems/client-and-validator.md) — `hc` typed RPC client (`DetailedError`, host-override prevention, `deepMerge`) and `validator()` media-type matching & null-prototype maps
- [docs/subsystems/jsx.md](docs/subsystems/jsx.md) — `StringBuffer` SSR, default HTML escaping & `raw()`, streaming `<Suspense>`, per-tree async `Context.Provider` isolation, and `jsxRenderer`
- [docs/subsystems/jsx-dom.md](docs/subsystems/jsx-dom.md) — Deep dive on the `hono/jsx/dom` browser reconciler, hooks, portals, view transitions, and hybrid SSR client islands
- [docs/subsystems/adapters.md](docs/subsystems/adapters.md) — Standalone `@hono/*` adapter isolation, boundary translation, header sanitization, multi-valued `Set-Cookie`, and binary/BOM preservation
- [docs/subsystems/edge-adapters.md](docs/subsystems/edge-adapters.md) — Deep dive on Cloudflare Workers/Pages, Deno, Bun, Vercel, Netlify, Fastly Compute, and Service Worker integrations

## Quick Workflow Tips

- **Start narrow:** Run `./node_modules/.bin/vitest run --config vitest.local.mjs <file>` on the colocated `.test.ts` file while iterating, then run the full enclosing subsystem directory and `./node_modules/.bin/tsc -p tsconfig.json --noEmit --skipLibCheck`.
- **Cross-router changes:** Any route-syntax or validation change in `src/router/**` must stay synchronized across `RegExpRouter`, `PatternRouter`, `LinearRouter`, and `TrieRouter` and pass `src/router/common.case.test.ts`.
- **Adapter changes:** Run Vitest on `adapters/<platform>/` and type-check via `./node_modules/.bin/tsc -p tsconfig.json --noEmit --skipLibCheck` (plus `./node_modules/.bin/tsc -p adapters/<platform>/tsconfig.json --noEmit` in a linked workspace).
- **Quick Verification Matrix:**
  - Core unit tests: `./node_modules/.bin/vitest run --config vitest.local.mjs src/<subsystem>/`
  - Cross-router parity: `./node_modules/.bin/vitest run --config vitest.local.mjs src/router/common.case.test.ts`
  - Declaration emit (`NodeNext`): `./node_modules/.bin/vitest run --config vitest.local.mjs build/declaration-emit.test.ts`
  - Core TypeScript check: `./node_modules/.bin/tsc -p tsconfig.json --noEmit --skipLibCheck`

## Quick Reference: Key Core & Infrastructure Files

- **Core request pipeline:**
  - `src/hono-base.ts` — `HonoBase` routing, sub-app `.route()`/`.basePath()`/`.mount()`, and `#dispatch`
  - `src/context.ts` & `src/request.ts` — `Context` staged headers & response builders, `HonoRequest` multi-read `bodyCache`
  - `src/compose.ts` — Onion-model async middleware runner and `c.error` capture
  - `src/http-exception.ts` & `src/router.ts` — `HTTPException`, `Router<T>`, `Result<T>`, `UnsupportedPathError`, `METHODS`
- **Foundational leaf utilities (`src/utils/`):**
  - `src/utils/url.ts`, `src/utils/body.ts`, `src/utils/cookie.ts` — Linear-time URL scanning, null-prototype form parsing, name-bound signed cookies
  - `src/utils/mime.ts` & `src/utils/filepath.ts` — Curated zero-dependency MIME/charset lookup and traversal-safe asset path normalization
  - `src/utils/buffer.ts`, `src/utils/encode.ts`, `src/utils/crypto.ts`, `src/utils/jwt/` — Web Crypto `timingSafeEqual`, base64/canonical base64url, JWT/JWK verification
  - `src/utils/stream.ts`, `src/utils/headers.ts`, `src/utils/html.ts` — `StreamingApi`, `Cache-Control` helpers, `StringBuffer` & `raw()` HTML escaping
- **Packaging & `.d.ts` verification:**
  - `package.json` & `jsr.json` — ESM-only subpath `exports` (`types` + `default`) and JSR source mirrors
  - `build/dts-plugins.ts` & `build/declaration-emit.test.ts` — Module-augmentation `.js` specifier rewriting and `NodeNext` fixtures
