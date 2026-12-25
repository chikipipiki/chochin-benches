---
status: accepted
date: 2026-11-29
tags: [jsx]
scope:
  - src/jsx/hooks/**
  - src/jsx/dom/hooks/**
exemplars:
  - {path: src/jsx/hooks/index.ts, symbol: useState}
  - {path: src/jsx/hooks/index.ts, symbol: useSyncExternalStore}
  - {path: src/jsx/dom/hooks/index.ts, symbol: useActionState}
supersedes: []
superseded-by: null
---

# JSX hooks store per-node slots on DOM_STASH, degrade safely on SSR, and serialize form actions

## Context

Universal components written with `hono/jsx` hooks (`useState`, `useEffect`, `useMemo`, `useRef`, `useSyncExternalStore`) execute both during string SSR (where no VDOM fiber exists) and in the browser under `hono/jsx/dom`. Meanwhile, client form hooks (`useActionState`, `useOptimistic`, `useFormStatus`) manage overlapping asynchronous submissions where out-of-order completions or unhandled promise rejections would corrupt UI state.

## Decision

Core hooks in `src/jsx/hooks/index.ts` MUST read the active `[context, node]` pair from `buildDataStack.at(-1)`, store hook state in slot arrays under `node[DOM_STASH][1]` indexed by an incrementing `node[DOM_STASH][0]` cursor, and gracefully return stateless SSR defaults when `buildDataStack` is empty — EXCEPT `useSyncExternalStore()`, which MUST throw if `getServerSnapshot` is omitted during SSR. `use()` MUST cache settled promise outcomes in `resolvedPromiseValueMap` (`WeakMap`) and throw pending promises for `Suspense` boundaries. Client-only form hooks in `src/jsx/dom/hooks/index.ts` MUST serialize `useActionState()` calls sequentially through a per-hook promise queue (starting immediately when idle, passing each action's return value as the next action's state) and track in-flight form actions in `registerAction()` via `.then(remove, remove)` (never `.finally()`) so `useOptimistic()` reverts after `Promise.allSettled(actions)` without creating unhandled rejections.

## Why

- Storing hook slots directly on `node[DOM_STASH]` removes the need for a separate hook-instance table and ties lifetime directly to VDOM node retention.
- Graceful empty-`buildDataStack` fallbacks let components using `useState`/`useEffect`/`useCallback` render cleanly on the server without branching on `typeof window`.
- Using `.then(remove, remove)` in `registerAction()` avoids `.finally()`'s derived rejected promise that would trigger unhandled-rejection errors when a form action fails.
- Rejected: swapping `useSyncExternalStore` subscriptions via a returned effect cleanup on `subscribe` change — cleanup runs synchronously during render, leaving an unsubscribed gap before effect flush.

## Consequences

- Hook call order within a component must stay unconditional across renders so `node[DOM_STASH][0]` aligns with the stored slot arrays.

## Reuse

Follow the `buildDataStack` / `DOM_STASH` slot pattern in `src/jsx/hooks/index.ts` and the action queue in `src/jsx/dom/hooks/index.ts`.
