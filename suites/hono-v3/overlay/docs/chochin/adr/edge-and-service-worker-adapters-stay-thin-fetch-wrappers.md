---
status: accepted
date: 2026-11-29
tags: [adapter]
scope:
  - adapters/vercel/**
  - adapters/netlify/**
  - adapters/service-worker/**
exemplars:
  - {path: adapters/vercel/src/handler.ts, symbol: handle}
  - {path: adapters/netlify/src/handler.ts, symbol: handle}
  - {path: adapters/service-worker/src/handler.ts, symbol: handle}
supersedes: []
superseded-by: null
---

# Edge and Service Worker adapters stay thin Web-Standard handle(app) wrappers over app.fetch

## Context

Vercel Edge/Functions, Netlify Functions/Edge, and browser Service Workers already speak Web Standard `Request` and `Response`, differing only in how platform context, client IP metadata, and `FetchEvent` passthrough are wired at the entry point. Re-buffering requests or inventing bespoke event translation layers would add latency and break streaming.

## Decision

Web-Standard deployment adapters (`adapters/vercel/**`, `adapters/netlify/**`, `adapters/service-worker/**`) MUST export a thin `handle(app)` factory that delegates directly to `app.fetch(...)` without buffering request or response bodies:
- `@hono/vercel` (`adapters/vercel/src/handler.ts`) passes `req` directly to `app.fetch(req)` and resolves `getConnInfo` from `x-real-ip`.
- `@hono/netlify` (`adapters/netlify/src/handler.ts`) forwards Netlify's second argument via `app.fetch(req, { context })` and resolves `getConnInfo` from `c.env.context?.ip`.
- `@hono/service-worker` (`adapters/service-worker/src/handler.ts` and `src/index.ts`) binds `evt.respondWith(...)`, passes `evt` as the execution context (`app.fetch(evt.request, {}, evt)`), falls back to a `globalThis`-bound `opts.fetch(evt.request)` when the app returns `404`, and provides `fire(app, options)` as a thin `addEventListener('fetch', handle(app, options))` helper.

## Why

- Passing native `Request` and returning `app.fetch(...)` preserves zero-copy streaming and avoids duplicating core routing or header logic.
- Binding `globalThis.fetch.bind(globalThis)` in `@hono/service-worker` prevents `Illegal invocation` errors when falling through on `404` in browser service workers.
- Wrapping Netlify's platform context inside `{ context }` keeps `c.env` consistently shaped as an object across adapters.
- Rejected: silently swallowing `404` responses in Service Worker without an opt-out `opts.fetch` fallback — would break unhandled browser asset requests passing through a service worker.

## Consequences

- Each adapter stays tiny (~10–40 lines) and must remain independently publishable without cross-importing sibling adapters.

## Reuse

Follow the `handle(app)` and `getConnInfo` structure in `adapters/vercel/src/`, `adapters/netlify/src/`, and `adapters/service-worker/src/` for new Web-Standard runtimes.
