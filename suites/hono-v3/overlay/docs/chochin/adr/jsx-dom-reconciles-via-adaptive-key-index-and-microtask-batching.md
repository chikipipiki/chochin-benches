---
status: accepted
date: 2026-11-29
tags: [jsx]
scope:
  - src/jsx/dom/render.ts
  - src/jsx/dom/client.ts
exemplars:
  - {path: src/jsx/dom/render.ts, symbol: build}
  - {path: src/jsx/dom/render.ts, symbol: update}
  - {path: src/jsx/dom/client.ts, symbol: createRoot}
supersedes: []
superseded-by: null
---

# JSX-DOM reconciler uses adaptive key indexing, microtask update coalescing, and phased effect flushing

## Context

`hono/jsx/dom` provides a lightweight client-side virtual DOM runtime compatible with React-like APIs (`createRoot`, `hydrateRoot`, `flushSync`, `createPortal`, signals). Allocating key maps for every small sibling list or performing synchronous DOM commits on every `setState` call hurts bundle size and interactive frame times.

## Decision

Child reconciliation in `build()` (`src/jsx/dom/render.ts`) MUST start with a linear scan over `oldVChildren` and lazily build a `Map` via `indexChildrenByKey()` ONLY after scan steps exceed `2 * oldVChildren.length` (falling back to linear matching when duplicate keys or unkeyed elements appear, and preserving removal order). State-triggered `update()` calls MUST coalesce multiple updates on the same `NodeObject` within a microtask via `updateMap` (canceling superseded pending updates and executing synchronously only inside `flushSync()`). DOM application MUST run `useInsertionEffect` and `useLayoutEffect` synchronously after patching, and defer `useEffect` callbacks via `requestAnimationFrame`. `createRoot()` / `hydrateRoot()` in `src/jsx/dom/client.ts` MUST wrap the root in a `useState`-backed host component and throw `Error('Cannot update an unmounted root')` if `render()` is called after `unmount()`.

## Why

- Adaptive key indexing avoids `Map` allocation on static or small lists while preventing O(n^2) degradation on large keyed list reorderings.
- Microtask coalescing via `updateMap` batches multiple state transitions in one event handler into a single render/patch pass.
- Running `useInsertionEffect` -> `useLayoutEffect` -> `requestAnimationFrame(useEffect)` matches browser paint lifecycle expectations without extra scheduler overhead.
- Rejected: validating DOM attribute names with upfront regex checks in `applyProps()` — catching `DOMException('InvalidCharacterError')` lazily is faster on valid attributes.

## Consequences

- `hydrateRoot()` in `hono/jsx/dom` delegates directly to `createRoot().render()` and replaces container children via `container.replaceChildren(fragment)`.
- Tests asserting DOM updates after state changes must `await Promise.resolve()` (or wrap updates in `flushSync`) and account for `requestAnimationFrame` on `useEffect`.

## Reuse

Follow `build`, `update`, `renderNode`, and `flushSync` in `src/jsx/dom/render.ts` and `createRoot` in `src/jsx/dom/client.ts`.
