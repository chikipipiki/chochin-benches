# Build, Packaging, and Declaration Emit

Hono publishes over 70 tree-shakable subpath exports (`hono`, `hono/tiny`, `hono/quick`, `hono/cors`, `hono/jwt`, `hono/client`, `hono/streaming`, `hono/jsx`, `hono/validator`, `hono/utils/*`, etc.) to both **npm** and **JSR**, alongside 10 standalone `@hono/*` runtime adapter packages under `adapters/*`. Because downstream consumers span Node ESM (`moduleResolution: NodeNext`), TypeScript `bundler` mode (Vite, esbuild, Wrangler), Deno native TypeScript imports, and Bun, packaging changes must keep compiled JavaScript, emitted `.d.ts` files, `package.json`, and `jsr.json` strictly synchronized.

> **See also:** [Architecture Overview](ARCHITECTURE.md), [Testing Guide](testing.md), [Middleware Subsystem](subsystems/middleware.md), [Writing Middlewares](guides/writing-middleware.md), [Runtime Adapters](subsystems/adapters.md), [Edge Adapters](subsystems/edge-adapters.md), [Writing Adapters](guides/writing-adapters.md), and [JSX DOM Renderer](subsystems/jsx-dom.md).

---

## v4 → v5 Packaging Evolution

Knowing why Hono v5 dropped several legacy v4 conventions prevents contributors from accidentally reintroducing outdated manifest boilerplate.

### Legacy Hono v4 Layout (Superseded)

In Hono v4, every public subpath had to support three module resolution schemes simultaneously:

1. Modern ESM via `exports["./<name>"].import` → `./dist/...`
2. CommonJS via `exports["./<name>"].require` → `./dist/cjs/...`
3. Legacy TypeScript `moduleResolution: "node"` (`node10`), which ignored `package.json` `exports` completely and resolved `.d.ts` files exclusively via a top-level `typesVersions["*"]` map mirroring every subpath.

Adding a single middleware or helper in v4 required updating `exports` (`types`, `import`, `require`) *and* mirroring the entry in `typesVersions["*"]`—creating 200+ lines of duplicate manifest mappings and risking dual-package hazard whenever ESM and CJS copies loaded in the same Node process.

### Current Hono v5 ESM-Only Model

Hono v5 streamlined its packaging in three coordinated milestones:

- **Dropped CommonJS (`#5114`):** Hono v5 is strictly **ESM-only** (`"type": "module"`). There is no `./dist/cjs/` output and no `require` condition in `package.json`.
- **Removed `typesVersions` (`#5519`):** Modern TypeScript (`NodeNext`, `Bundler`, Deno, Bun) resolves declaration files directly through standard ESM `exports`. `typesVersions` was removed completely.
- **Extracted runtime adapters (`#5499`):** Runtime adapters moved out of `src/adapter/` into standalone `@hono/*` packages under `adapters/<platform>/`.

---

## Subpath Entry-Point Layout and Manifest Rules

Every public subpath in core Hono follows a uniform layout so `vp pack` / `tsdown`, `tsc`, and `publint` emit consistent ESM and `.d.ts` trees:

### 1. Directory Convention and `@module` JSDoc Header

Every middleware, helper, router, or domain subpath MUST live at `src/<domain>/<name>/index.ts` (for example, `src/middleware/etag/index.ts`, `src/helper/cookie/index.ts`, `src/helper/streaming/index.ts`) and start with a leading `@module` JSDoc block:

```ts
/**
 * @module
 * ETag Middleware for Hono.
 */
```

This uniform layout ensures `vp pack` and `publint` produce clean, predictable ESM and `.d.ts` trees and keeps JSR module documentation complete.

### 2. ESM-Only `package.json` `exports`

Every public subpath added under `package.json` `exports` MUST declare an ESM-only entry with `types` and `default` pointing at `./dist/...`:

```json
{
  "exports": {
    "./etag": {
      "types": "./dist/types/middleware/etag/index.d.ts",
      "default": "./dist/middleware/etag/index.js"
    }
  }
}
```

- **Do NOT add `require` conditions** or `./dist/cjs/...` paths.
- **Do NOT add `typesVersions`** to `package.json`.
- **Keep `types` before `default`** so TypeScript resolves declaration files first.
- **Keep `package.json` free of runtime `dependencies`** (zero runtime dependencies is a repository-wide invariant).

### 3. Mirroring in `jsr.json`

Whenever a public subpath is published to JSR, mirror the subpath in `jsr.json` pointing directly at the TypeScript entry point:

```json
{
  "exports": {
    "./etag": "./src/middleware/etag/index.ts"
  }
}
```

### How Downstream Consumers Resolve Subpaths

| Consumer Environment | Manifest Read | Entry Resolved | Types Resolved |
|---|---|---|---|
| Node.js + TypeScript (`NodeNext`) | `package.json` `exports` | `./dist/.../index.js` | `./dist/types/.../index.d.ts` (with `.js` augmentation specifiers) |
| Vite / esbuild / Wrangler (`Bundler`) | `package.json` `exports` | `./dist/.../index.js` | `./dist/types/.../index.d.ts` |
| Bun | `package.json` `exports` | `./dist/.../index.js` | `./dist/types/.../index.d.ts` |
| Deno (`jsr:@hono/hono`) | `jsr.json` `exports` | `./src/.../index.ts` | `./src/.../index.ts` (source TypeScript directly!) |

---

## Build Pipeline and Artifact Map

```text
  src/**/*.ts (ESM TypeScript source, bare `declare module` specifiers)
         │
         ├──────────────────────────────────────────────────────────┐
         ▼                                                          ▼
  JS Emit (`vp pack` / `tsdown`)                      Declaration Emit (`tsc` + `build/dts-plugins.ts`)
    - Emits ESM bundles under ./dist/**/*.js            - Emits ./dist/types/**/*.d.ts
    - Zero runtime dependencies                         - Runs `addExtensionToModuleAugmentationInDts`
    - Preserves subpath tree-shaking boundaries           to rewrite bare `declare module '../..'`
         │                                                -> `declare module '../../index.js'`
         └──────────────────────────┬───────────────────────────────┘
                                    ▼
                         Validation & Checks
    1. `./node_modules/.bin/tsc -p tsconfig.json --noEmit --skipLibCheck`
    2. `./node_modules/.bin/vitest run --config vitest.local.mjs build/declaration-emit.test.ts`
    3. `./node_modules/.bin/tsc -p adapters/<platform>/tsconfig.json --noEmit`
    4. `publint` package validation on release builds
```

| Path | Role in Build |
|---|---|
| `package.json` | ESM-only `exports` (`types` + `default`), zero runtime `dependencies`, scripts |
| `jsr.json` | JSR subpath exports pointing directly to `src/**/*.ts` |
| `tsconfig.json` | Core TypeScript compiler config checked via `tsc -p tsconfig.json --noEmit --skipLibCheck` |
| `build/dts-plugins.ts` | `.d.ts` post-processing plugins, including `addExtensionToModuleAugmentationInDts` |
| `build/declaration-emit.test.ts` | Tests emitted `.d.ts` resolution under strict `moduleResolution: NodeNext` |
| `build/fixtures/` | Consumer fixture files verifying middleware module augmentations (`jwt`, `request-id`, etc.) |
| `adapters/<platform>/tsconfig.json` | Standalone TypeScript config for each `@hono/*` adapter package |

---

## Middleware Module Augmentation and `.d.ts` Rewriting

Several built-in middlewares extend core Hono interfaces such as `ContextVariableMap` using TypeScript's `declare module` syntax (for example, `src/middleware/jwt/index.ts` declaring `jwtPayload` so `c.get('jwtPayload')` is strongly typed automatically).

### Why `src/` and `dist/types/` Need Different Specifiers

- **Node TypeScript (`moduleResolution: "NodeNext"`):** Reads emitted `.d.ts` files in `dist/types/` and requires explicit `.js` extensions on relative module augmentation specifiers (e.g., `declare module '../../index.js'`). Leaving `'../..'` un-rewritten in emitted `.d.ts` silently breaks `ContextVariableMap` augmentation under `NodeNext`.
- **Deno (`deno check` / `deno test` / JSR):** Type-checks `src/` TypeScript files directly without built `.js` files on disk. Writing `declare module '../../index.js'` in `src/middleware/jwt/index.ts` causes Deno to fail immediately with `TS2664` because `src/index.js` does not exist.

### Exact Source vs. Emitted `.d.ts` Transformation

Hono bridges both ecosystems cleanly in two steps:

1. **In `src/middleware/**`, ALWAYS write bare extensionless relative specifiers** (`declare module '../..'` or `declare module '../../context'`), **NEVER** `'../../index.js'` or `'../../context.js'`:
   ```ts
   // src/middleware/jwt/index.ts (source — Deno-compatible!)
   declare module '../..' {
     interface ContextVariableMap {
       jwtPayload: any
     }
   }
   ```
2. **Rewrite to `.js` strictly during `.d.ts` emit via `build/dts-plugins.ts`:**
   `addExtensionToModuleAugmentationInDts` transforms the emitted declaration into:
   ```ts
   // dist/types/middleware/jwt/index.d.ts (emitted — NodeNext-compatible!)
   declare module '../../index.js' {
     interface ContextVariableMap {
       jwtPayload: any
     }
   }
   ```
3. **Require a fixture test in `build/declaration-emit.test.ts`:**
   Every middleware that adds or modifies a `ContextVariableMap` or core module augmentation MUST have a fixture under `build/fixtures/` exercised by `build/declaration-emit.test.ts`. Keep `build/dts-plugins.ts` updated if a new relative augmentation path pattern is introduced. See [Middleware Subsystem](subsystems/middleware.md#module-augmentations-declare-module-in-srcmiddleware) and [Writing Middlewares](guides/writing-middleware.md) for authoring conventions.

---

## Standalone Runtime Adapter Packages (`adapters/*`)

Each directory under `adapters/<platform>/` (`ant`, `aws-lambda`, `bun`, `cloudflare-pages`, `cloudflare-workers`, `deno`, `lambda-edge`, `netlify`, `service-worker`, `vercel`) is packaged and type-checked as a standalone `@hono/*` package:

- Never import from sibling `adapters/<other>/` packages.
- Promote shared platform-agnostic utilities downward into core `src/utils/`, `src/helper/`, or `src/middleware/`.
- Declare any newly referenced ambient runtime globals (such as `Deno` APIs in `adapters/deno`) inside the adapter's local ambient declaration file (e.g., `adapters/deno/src/deno.d.ts`) so standalone type-checking passes cleanly:
  ```sh
  ./node_modules/.bin/tsc -p adapters/<platform>/tsconfig.json --noEmit
  ```

See [Runtime Adapters](subsystems/adapters.md), [Edge Adapters](subsystems/edge-adapters.md), and [Writing Adapters](guides/writing-adapters.md) for package structure and platform-specific requirements.

---

## DOM-Free Public Types and Bundle-Size Discipline

- **No DOM-only global types in `src/helper/**`:** Server and edge projects frequently compile without `"dom"` in `tsconfig.json` `lib`. Keep public helper signatures—especially `src/helper/websocket/**` (`defineWebSocketHelper`, `WSContext`, `WSEvents`)—free of `Window` and `WebSocketEventMap`.
- **Respect `hono/tiny` and `hono/quick` bundle budgets:** Keep `PatternRouter` and `RegExpRouter` validation compact and linear (relying on `SmartRouter` → `TrieRouter` fallback rather than shipping stateful regex grammar parsers).
- **Keep `hono/client` browser-lean:** Restrict `src/client/**` imports to root types and `src/utils/**` so frontend bundlers never pull server middlewares, routers, or `HTTPException` into browser chunks.

---

## Checklist When Adding a New Public Subpath

- [ ] Entry file placed at `src/<domain>/<name>/index.ts` with a leading `/** @module ... */` JSDoc block.
- [ ] ESM-only entry (`types` + `default`) added to `package.json` `exports` (no `require`, no `typesVersions`, zero runtime `dependencies`).
- [ ] Matching subpath mirrored in `jsr.json` if part of the JSR surface.
- [ ] Any `declare module` in `src/middleware/**` uses a bare relative specifier, is rewritten by `build/dts-plugins.ts`, and is tested in `build/declaration-emit.test.ts`.
- [ ] `./node_modules/.bin/tsc -p tsconfig.json --noEmit --skipLibCheck` and Vitest unit tests pass.


---

## Anatomy of `package.json` `exports` and `jsr.json`

Hono intentionally enumerates its public subpaths explicitly in `package.json` `exports` and `jsr.json` rather than exposing a single catch-all wildcard (`"./*"`). Explicit entries give TypeScript IDE auto-import accurate module paths, let `publint` validate every single entry point, and ensure internal files cannot be imported accidentally by downstream consumers.

### Example Multi-Subpath Layout in `package.json` (ESM-Only)

```json
{
  "name": "hono",
  "type": "module",
  "exports": {
    ".": {
      "types": "./dist/types/index.d.ts",
      "default": "./dist/index.js"
    },
    "./tiny": {
      "types": "./dist/types/preset/tiny.d.ts",
      "default": "./dist/preset/tiny.js"
    },
    "./quick": {
      "types": "./dist/types/preset/quick.d.ts",
      "default": "./dist/preset/quick.js"
    },
    "./cors": {
      "types": "./dist/types/middleware/cors/index.d.ts",
      "default": "./dist/middleware/cors/index.js"
    },
    "./jwt": {
      "types": "./dist/types/middleware/jwt/index.d.ts",
      "default": "./dist/middleware/jwt/index.js"
    },
    "./client": {
      "types": "./dist/types/client/index.d.ts",
      "default": "./dist/client/index.js"
    },
    "./jsx": {
      "types": "./dist/types/jsx/index.d.ts",
      "default": "./dist/jsx/index.js"
    },
    "./jsx/jsx-runtime": {
      "types": "./dist/types/jsx/jsx-runtime.d.ts",
      "default": "./dist/jsx/jsx-runtime.js"
    }
  }
}
```

And the matching mirror inside `jsr.json`:

```json
{
  "name": "@hono/hono",
  "exports": {
    ".": "./src/index.ts",
    "./tiny": "./src/preset/tiny.ts",
    "./quick": "./src/preset/quick.ts",
    "./cors": "./src/middleware/cors/index.ts",
    "./jwt": "./src/middleware/jwt/index.ts",
    "./client": "./src/client/index.ts",
    "./jsx": "./src/jsx/index.ts",
    "./jsx/jsx-runtime": "./src/jsx/jsx-runtime.ts"
  }
}
```

Notice what is intentionally **absent** from `package.json`:
- Zero runtime `dependencies`.
- Zero `require` conditions or `./dist/cjs/...` paths (dropped in v5 `#5114`).
- Zero `typesVersions` map (removed in v5 `#5519`).

---

## Inside `build/dts-plugins.ts` and `build/declaration-emit.test.ts`

Whenever a middleware augments `ContextVariableMap` or another core module:

1. **In `src/middleware/<name>/index.ts`:** Write a bare extensionless relative specifier (`declare module '../..'` or `declare module '../../context'`).
2. **In `build/dts-plugins.ts`:** `addExtensionToModuleAugmentationInDts` inspects emitted `.d.ts` files for `declare module '<relative-path>'` declarations and rewrites directory/file specifiers to explicit `.js` paths (`'../../index.js'`, `'../../context.js'`) required by TypeScript's `moduleResolution: "NodeNext"`.
3. **In `build/fixtures/` & `build/declaration-emit.test.ts`:** Add a consumer fixture file that imports `Hono` and your middleware under strict `NodeNext` settings and asserts that `c.get('<varName>')` resolves to the augmented type (not `unknown` or a compile error). Run:
   ```sh
   ./node_modules/.bin/vitest run --config vitest.local.mjs build/declaration-emit.test.ts
   ```

---

## Troubleshooting Packaging and Type-Resolution Errors

| Symptom / Error | Root Cause | Fix |
|---|---|---|
| Deno `TS2664`: Invalid module name in augmentation `'../../index.js'` | `.js` extension was written directly in `src/middleware/**` | Change to bare `'../..'` (or `'../../context'`) in `src/` and let `build/dts-plugins.ts` rewrite it in emitted `.d.ts` |
| Downstream `NodeNext` consumer sees `c.get('myVar')` as `unknown` | Emitted `.d.ts` left `'../..'` un-rewritten | Check `addExtensionToModuleAugmentationInDts` in `build/dts-plugins.ts` and add a test in `build/declaration-emit.test.ts` |
| `TS2304`: Cannot find name `'WebSocketEventMap'` or `'Window'` | DOM-only global leaked into `src/helper/**` public types | Replace with a minimal local structural interface (no `lib.dom.d.ts` dependency) |
| `tsc -p adapters/deno/tsconfig.json --noEmit` fails on `Deno.foo` | Newly used Deno runtime API missing from local ambient types | Declare the API in `adapters/deno/src/deno.d.ts` |
| `publint` warns on subpath export ordering | `"default"` listed before `"types"` in `package.json` `exports` | Always place `"types"` before `"default"` in every `exports` entry |


---

## Working With `tsdown`, `vp pack`, and `tsc` Locally

Hono's build emits two parallel artifact trees under `./dist/` (gitignored in source commits, generated at build/publish time):

1. **Compiled ESM JavaScript (`./dist/**/*.js`):** Produced by the bundler (`vp pack` / `tsdown`) directly from `src/**/*.ts`, preserving clean subpath entry points and tree-shaking annotations (`/* @__PURE__ */` where appropriate) without bundling external runtime dependencies.
2. **TypeScript Declaration Files (`./dist/types/**/*.d.ts`):** Emitted from TypeScript and post-processed by `build/dts-plugins.ts` so relative `declare module` augmentations in `src/middleware/**` receive explicit `.js` suffixes (`declare module '../../index.js'`) for downstream `moduleResolution: NodeNext` consumers.

### Local Verification Sequence Before Merging Packaging or Type Changes

```sh
# 1. Fast core TypeScript check (no emit)
./node_modules/.bin/tsc -p tsconfig.json --noEmit --skipLibCheck

# 2. Verify declaration emit & NodeNext augmentation resolution
./node_modules/.bin/vitest run --config vitest.local.mjs build/declaration-emit.test.ts

# 3. Verify any modified standalone adapter package independently
./node_modules/.bin/tsc -p adapters/aws-lambda/tsconfig.json --noEmit
./node_modules/.bin/tsc -p adapters/deno/tsconfig.json --noEmit
```

---

## Bundle-Size Budgeting and Tree-Shaking Audits

Edge platforms (Cloudflare Workers free/paid worker size limits, Fastly Compute, browser Service Workers, and Vite/Next.js client bundles importing `hono/client`) care deeply about minified and gzipped output size. Four structural properties keep Hono's presets small:

| Bundle Target | Expected Contents | Common Accidental Bloat Sources |
|---|---|---|
| `hono` (default) | `HonoBase`, `Context`, `HonoRequest`, `SmartRouter` (`RegExpRouter` + `TrieRouter`), core `src/utils/url.ts` | Pulling unused middlewares or JSX helpers into `src/hono-base.ts` or `src/context.ts` |
| `hono/tiny` | `HonoBase`, `Context`, `HonoRequest`, `PatternRouter` | Adding heavy stateful regex/AST parsers into `src/router/pattern-router/` or `src/router/utils.ts` |
| `hono/quick` | `HonoBase`, `Context`, `HonoRequest`, `LinearRouter` | Importing `RegExpRouter` or `TrieRouter` helpers into `LinearRouter` |
| `hono/client` | `hc` proxy, `src/client/utils.ts`, `DetailedError`, tiny pieces of `src/utils/` | Importing `HTTPException`, `src/middleware/`, `src/helper/`, `src/router/`, or `node:*` into `src/client/` |
| `hono/jsx/dom` | Client DOM reconciler & hooks ([JSX DOM Guide](subsystems/jsx-dom.md)) | Importing SSR streaming code (`src/jsx/streaming.ts`) into `src/jsx/dom/` |

Whenever adding a shared helper between two modules, verify its placement in the dependency graph (see [Utilities & Internals](utils-and-internals.md)):
- Pure & stateless and needed by multiple subsystems → `src/utils/`
- Router-specific compact helper → `src/router/utils.ts`
- Middleware-specific logic → keep inside `src/middleware/<name>/` (never import across sibling middlewares)
- Platform-specific glue → keep inside `adapters/<platform>/` (never import across sibling adapters)


---

## Adding a New Middleware Augmentation Fixture (`build/fixtures/`)

When adding `declare module '../..'` (or `declare module '../../context'`) to a built-in middleware, follow this exact 4-step workflow:

1. **Author the bare relative augmentation in `src/middleware/<name>/index.ts`:**
   ```ts
   declare module '../..' {
     interface ContextVariableMap {
       myFeature: MyFeatureState
     }
   }
   ```
2. **Confirm `build/dts-plugins.ts` rewrites the specifier:**
   Check `addExtensionToModuleAugmentationInDts` in `build/dts-plugins.ts` so the relative path (`'../..'` or `'../../context'`) rewrites cleanly to `'../../index.js'` or `'../../context.js'` in the emitted `.d.ts` file.
3. **Add a consumer fixture under `build/fixtures/` and assert it in `build/declaration-emit.test.ts`:**
   Write a minimal fixture importing `Hono` and your middleware subpath under `moduleResolution: "NodeNext"` and asserting `c.get('myFeature')` resolves to `MyFeatureState`.
4. **Run both core type-checking and declaration-emit tests:**
   ```sh
   ./node_modules/.bin/tsc -p tsconfig.json --noEmit --skipLibCheck
   ./node_modules/.bin/vitest run --config vitest.local.mjs build/declaration-emit.test.ts
   ```
