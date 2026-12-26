---
status: accepted
date: 2026-11-29
tags: [helper, adapter, architecture]
scope:
  - src/helper/conninfo/**
exemplars:
  - {path: src/helper/conninfo/types.ts, symbol: ConnInfo}
  - {path: src/helper/conninfo/types.ts, symbol: GetConnInfo}
supersedes: []
superseded-by: null
---

# ConnInfo helper exports only runtime-agnostic types for adapter-injected lookup

## Context

Extracting a client's remote IP address and port differs on every platform: Cloudflare Workers exposes `cf-connecting-ip`, Vercel exposes `x-real-ip`, Netlify injects `c.env.context.ip`, and Bun/Deno/Node read native socket metadata. Guessing headers inside core would risk IP spoofing via untrusted client headers or couple core to platform globals.

## Decision

`src/helper/conninfo/` MUST export ONLY TypeScript interfaces and types (`ConnInfo`, `NetAddrInfo`, `AddressType`, `GetConnInfo`) with zero runtime implementation. Each runtime adapter (`adapters/<platform>/src/conninfo.ts`) MUST implement and export `getConnInfo: GetConnInfo` using only that platform's authoritative connection source. Core middlewares that require client addresses (such as `ipRestriction`) MUST accept a `GetConnInfo` callback via dependency injection rather than attempting runtime detection.

## Why

- Separating the `GetConnInfo` contract from runtime implementations prevents core from trusting spoofable `X-Forwarded-For` headers by default.
- Zero runtime code in `hono/conninfo` keeps type-only imports completely erased in bundles.
- Dependency injection allows applications behind custom reverse proxies to supply a custom `getConnInfo` implementation alongside built-in adapter exports.
- Rejected: centralizing runtime-switched IP header heuristics in `src/helper/conninfo/` — breaks when deployments run behind non-standard proxies and leaks platform assumptions into core.

## Consequences

- Adding a new runtime adapter requires implementing `adapters/<platform>/src/conninfo.ts` conforming to `GetConnInfo` from `hono/conninfo`.
- `NetAddrInfo` allows `address` to be optional when a runtime cannot determine the remote address; callers must handle `undefined` safely.

## Reuse

Import `GetConnInfo` and `ConnInfo` from `src/helper/conninfo/index.ts` (`hono/conninfo`) in middlewares and adapter implementations.
