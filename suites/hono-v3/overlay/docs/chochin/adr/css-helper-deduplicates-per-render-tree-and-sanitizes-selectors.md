---
status: accepted
date: 2026-11-29
tags: [helper, jsx, security]
scope:
  - src/helper/css/**
exemplars:
  - {path: src/helper/css/index.ts, symbol: createCssContext}
  - {path: src/helper/css/common.ts, symbol: cssCommon}
  - {path: src/helper/css/common.ts, symbol: buildStyleString}
supersedes: []
superseded-by: null
---

# CSS helper hashes styles deterministically, sanitizes selectors, and deduplicates per render tree

## Context

`hono/css` generates scoped CSS class names and injects `<style>` rules during both buffered and streaming SSR as well as client-side DOM rendering. Without per-render deduplication, repeated components emit duplicate rules or leak styles across concurrent requests; without selector and style escaping, untrusted `cx()` inputs or custom slugs can break out of `<style>` blocks.

## Decision

Shared logic in `src/helper/css/common.ts` MUST deterministically hash minified CSS via `toHash()`, escape `</` as `<\/` in `buildStyleString()` after minification, validate custom `classNameSlug` outputs against `isValidClassName` / `isValidKeyframeName` (falling back to the hash and notifying `onInvalidSlug` on invalid slugs), and strip external `cx()` class names containing `<`, `{`, or `}`. On the server, `createCssContext()` in `src/helper/css/index.ts` MUST HTML-escape external class names before marking results `isEscaped = true`, track emitted rules per SSR render tree in a `WeakMap<object, usedClassNameData>` keyed by the render context object, and splice newly discovered rules into `<style id="...">` in-buffer (falling back to an inline append `<script>` when streaming has already flushed `<style>`).

## Why

- Keying emitted styles by the render-tree context object in a `WeakMap` isolates concurrent SSR requests and frees tracking state automatically once rendering finishes.
- Escaping `</` after minification prevents `</style>` breakout even when comments or template interpolation join `<` and `/`.
- Validating custom slugs and external `cx()` tokens prevents CSS rule injection when class names incorporate dynamic labels.
- Rejected: storing emitted class names in a module-level `Set` — omits required `<style>` rules for subsequent requests on the same isolate.

## Consequences

- Any new CSS helper feature (`css`, `cx`, `keyframes`, `viewTransition`) must keep parsing and hashing in `src/helper/css/common.ts` so SSR and `src/jsx/dom/css.ts` produce identical class names.

## Reuse

Extend `src/helper/css/common.ts` for shared CSS compilation and `createCssContext` in `src/helper/css/index.ts` for SSR emission.
