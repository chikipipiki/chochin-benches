# Hono — Repository Guide

Hono is a zero-dependency TypeScript web framework built on Web Standards.

## Directory Layout

- `src/` — Core framework (`hono-base.ts`, `context.ts`, `request.ts`, `router.ts`, `preset/`):
  - `src/router/` — Router implementations (`reg-exp-router`, `trie-router`, `linear-router`, `pattern-router`, `smart-router`)
  - `src/middleware/` — Built-in middlewares (`jwt`, `jwk`, `cors`, `etag`, `serve-static`, `timing`, etc.)
  - `src/helper/` — Helpers (`cookie`, `proxy`, `ssg`, `streaming`, `adapter`, `html`, `handler`, `websocket`)
  - `src/client/` — Typed RPC client (`hc`)
  - `src/validator/` — Request validation middleware
  - `src/jsx/` — JSX SSR, streaming, and DOM renderer
  - `src/utils/` — Leaf stateless utilities (`cookie`, `html`, `url`, `crypto`, `encode`, `mime`, `body`, `types`)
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

## Architecture Decisions

Repository architecture decisions live in `docs/chochin/adr/` and are surfaced automatically by Chochin hooks as you read or edit matching files.
