---
status: accepted
date: 2026-11-29
tags: [helper, http]
scope:
  - src/helper/accepts/**
exemplars:
  - {path: src/helper/accepts/accepts.ts, symbol: accepts}
  - {path: src/helper/accepts/accepts.ts, symbol: defaultMatch}
supersedes: []
superseded-by: null
---

# Accepts helper ranks by quality and specificity while preventing wildcards from overriding exact exclusions

## Context

Content negotiation across `Accept`, `Accept-Language`, and `Accept-Encoding` headers must handle quality weights (`q`), subtype wildcards (`text/*`), universal wildcards (`*/*`), mixed casing, and explicit `q=0` rejections. Naively dropping `q=0` entries before matching lets a subsequent `text/*;q=0.8` wildcard erroneously match a type the client explicitly rejected with `text/html;q=0`.

## Decision

`accepts()` in `src/helper/accepts/accepts.ts` MUST parse request headers via `parseAccept()` (returning `options.default` immediately when the header is missing), compare media types and language tags case-insensitively while returning the caller's original `supports` entry to preserve casing, and delegate selection to `defaultMatch()` (or `options.match`). `defaultMatch()` MUST record every exact-specificity entry (including `q=0` entries) in `exactTypes`, filter out `q <= 0` candidates, sort remaining entries by descending `q` and then descending specificity (exact `3` > subtype wildcard `2` > universal wildcard `1`), and block subtype wildcards (`type/*`) from matching any supported type present in `exactTypes`. Universal wildcards (`*` / `*/*`) MUST NOT match inside `matchType()`, falling through to `options.default`.

## Why

- Tracking `q=0` exact types in `exactTypes` enforces RFC 9110 §12.5.1: an exact media type's quality takes precedence over a broader subtype wildcard, so `text/html;q=0, text/*;q=1` never selects `text/html`.
- Returning the matched element from `options.supports` preserves caller-defined casing (e.g., `en-US`) after case-folded RFC comparison.
- Falling back to `options.default` on `*/*` lets servers pick their canonical default representation deterministically.
- Rejected: filtering out `q=0` before building `exactTypes` — silently re-enables explicitly rejected media types whenever a subtype wildcard is present.

## Consequences

- Callers needing custom wildcard semantics (such as matching `*/*` to the first `supports` entry instead of `default`) must pass a custom `match` function in `acceptsOptions`.

## Reuse

Use `accepts` and `defaultMatch` from `src/helper/accepts/accepts.ts` alongside `parseAccept` from `src/utils/accept.ts`.
