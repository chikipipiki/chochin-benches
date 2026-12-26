---
status: accepted
date: 2026-11-29
tags: [jsx, architecture]
scope:
  - src/jsx/dom/css.ts
  - src/jsx/dom/context.ts
  - src/jsx/dom/components.ts
exemplars:
  - {path: src/jsx/dom/css.ts, symbol: createCssJsxDomObjects}
  - {path: src/jsx/dom/context.ts, symbol: createContext}
  - {path: src/jsx/dom/components.ts, symbol: Suspense}
supersedes: []
superseded-by: null
---

# JSX-DOM bridges SSR/client divergence through internal DOM symbol hooks

## Context

Core JSX primitives (`Style`, `Context.Provider`, `ErrorBoundary`, `Suspense`) have fundamentally different execution models during string SSR (async streaming HTML buffers) versus browser DOM reconciliation (live `CSSStyleSheet` rules, synchronous VDOM tree traversal, and retryable promise throws). Branching on `typeof document` throughout SSR code would bloat server bundles and tangle client-only DOM APIs into SSR modules.

## Decision

Client-specific overrides under `src/jsx/dom/` MUST integrate with shared JSX modules via internal symbols (`DOM_RENDERER`, `DOM_ERROR_HANDLER`, `DOM_INTERNAL_TAG` from `src/jsx/constants.ts`) rather than runtime environment checks inside SSR renderers. Specifically: (1) `createCssJsxDomObjects()` in `src/jsx/dom/css.ts` MUST inject rules into `document.querySelector('style#<id>').sheet` via `CSSStyleSheet.insertRule()` with a per-sheet `addedStyles` `Set` (deferring via a microtask if `<style>` is not yet mounted) and attach its DOM `Style` via `[DOM_RENDERER]`; (2) `createContext()` in `src/jsx/dom/context.ts` MUST wrap children between `[DOM_INTERNAL_TAG]` push/pop nodes with a `[DOM_ERROR_HANDLER]` guard that pops on throw; and (3) `ErrorBoundary` and `Suspense` in `src/jsx/dom/components.ts` MUST attach `[DOM_ERROR_HANDLER]` to a `Fragment`, strictly discriminating `err instanceof Promise` (handled only by `Suspense`, re-thrown by `ErrorBoundary`, and vice versa).

## Why

- Symbol-based dispatch (`DOM_RENDERER`, `DOM_ERROR_HANDLER`) lets the same JSX components work across SSR and `hono/jsx/dom` while keeping browser DOM code isolated under `src/jsx/dom/`.
- Using `CSSStyleSheet.insertRule()` avoids re-parsing the entire `<style>` tag's `textContent` on every client-side style insertion.
- Pairing push/pop internal tag nodes with a `[DOM_ERROR_HANDLER]` ensures DOM context stacks never corrupt when a descendant throws or suspends.
- Rejected: unifying `Suspense` and `ErrorBoundary` error handling without `err instanceof Promise` discrimination — causes error boundaries to swallow suspended promises or suspense fallbacks to mask real exceptions.

## Consequences

- `Suspense` must wrap falsy fallbacks (`null`, `false`) in `jsx(Fragment, { children: fallback })` because `build()` treats a falsy `[DOM_ERROR_HANDLER]` return as "unhandled".

## Reuse

Use `DOM_RENDERER`, `DOM_ERROR_HANDLER`, and `DOM_INTERNAL_TAG` from `src/jsx/constants.ts` following `src/jsx/dom/css.ts`, `src/jsx/dom/context.ts`, and `src/jsx/dom/components.ts`.
