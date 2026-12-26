---
status: accepted
date: 2026-11-29
tags: [client, security]
scope:
  - src/client/**
exemplars:
  - {path: src/client/utils.ts, symbol: replaceUrlParam}
  - {path: src/client/utils.ts, symbol: deepMerge}
supersedes: []
superseded-by: null
---

# RPC client prevents host override via path params, preserves class instances in merge, and avoids regex slash trimming

## Context

`hono/client` (`hc`) builds request URLs from route templates and merges user-supplied `RequestInit` options. Unchecked path-parameter substitution can rewrite `/api/:id` into `//evil.com/x` (changing the request host/SSRF), naive deep-merging destroys `Headers`/`AbortSignal`/`Agent` class instances, and `/\/+$/` regex trimming risks ReDoS.

## Decision

In `src/client/**`: (1) URL parameter substitution MUST ensure a non-network-path URL cannot become a protocol-relative network path (`//...` or `/\...`) after parameter replacement, (2) option merging (`deepMerge`) MUST recurse only into plain objects (`proto === null || Object.getPrototypeOf(proto) === null`) and preserve class instances (`Headers`, `AbortSignal`, `URLSearchParams`, custom agents) untouched, and (3) trailing-slash removal MUST use a linear loop instead of a backtracking regex.

## Why

- Blocking `//` and `/\` prefix formation stops SSRF and credential-leakage attacks via untrusted path params.
- Preserving class instances in `deepMerge` keeps `AbortSignal`, custom `fetch` agents, and `Headers` intact.
- Linear trailing-slash trimming runs in guaranteed $O(n)$ time.
- Rejected: checking `typeof x === 'object'` in `deepMerge` — flattens class instances into plain objects and strips prototype methods.

## Consequences

- Any new URL builder or request-init merger in `src/client/**` must test host-override payloads (`//evil.com`, `/\evil.com`) and class-instance preservation.

## Reuse

Use `mergePath`, `replaceUrlParam`, and `deepMerge` from `src/client/utils.ts`.
