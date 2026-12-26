# JSX-DOM Client Runtime (`src/jsx/dom/`)

`hono/jsx/dom` is Hono's ~3 KB gzipped browser virtual DOM renderer. It compiles the exact same JSX component syntax as server-side `hono/jsx` while adding client-side reconciliation, React-compatible roots (`createRoot`, `hydrateRoot`, `flushSync`), hooks (`useState`, `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `useSyncExternalStore`, `use`, `useActionState`, `useOptimistic`, `useFormStatus`), portals, and live `<style>` rule injection—without pulling browser DOM APIs into server bundles.

This document walks through the client reconciler, update scheduling, hook storage and form-action serialization, and the internal symbol bridge that lets shared JSX primitives (`Style`, `Context.Provider`, `ErrorBoundary`, `Suspense`) behave natively in both SSR and the browser.

---

## Architecture: Client Runtime Module Map

| File | Responsibility |
|---|---|
| `src/jsx/dom/render.ts` | Virtual DOM tree construction (`build`), adaptive keyed child diffing (`indexChildrenByKey`), microtask update coalescing (`update`, `updateMap`, `flushSync`), prop patching (`applyProps`), phased effect flushing |
| `src/jsx/dom/client.ts` | `createRoot`, `hydrateRoot`, `unmount` guard, `useState`-backed root host component |
| `src/jsx/hooks/index.ts` | Universal core hooks (`useState`, `useReducer`, `useEffect`, `useLayoutEffect`, `useInsertionEffect`, `useMemo`, `useCallback`, `useRef`, `useId`, `useSyncExternalStore`, `use`) backed by `buildDataStack` and `DOM_STASH` |
| `src/jsx/dom/hooks/index.ts` | Client-only form & transition hooks (`useActionState`, `useOptimistic`, `useFormStatus`, `registerAction`) |
| `src/jsx/dom/css.ts` | `createCssJsxDomObjects` — client `CSSStyleSheet.insertRule()` style manager bridged via `[DOM_RENDERER]` |
| `src/jsx/dom/context.ts` | Client `createContext` using `[DOM_INTERNAL_TAG]` push/pop nodes and `[DOM_ERROR_HANDLER]` unwind guard |
| `src/jsx/dom/components.ts` | Client `ErrorBoundary` and `Suspense` discriminating `err instanceof Promise` via `[DOM_ERROR_HANDLER]` |
| `src/jsx/constants.ts` | Shared internal symbols (`DOM_RENDERER`, `DOM_ERROR_HANDLER`, `DOM_INTERNAL_TAG`, `DOM_STASH`) |

---

## Reconciliation Lifecycle (`src/jsx/dom/render.ts`)

Every initial mount and state-triggered re-render flows through `build()` → `apply()` in `src/jsx/dom/render.ts`:

```text
  setState(next) / root.render(<App />)
        │
        ├─► 1. Schedule Update (`update` + `updateMap`)
        │       • Coalesces multiple updates on the same `NodeObject` within one microtask
        │       • Cancels any superseded pending update for that node
        │       • Inside `flushSync(...)`: skips microtask queueing and runs synchronously!
        │
        ├─► 2. Reconcile Virtual Tree (`build`)
        │       • Pushes `[context, node]` onto `buildDataStack`
        │       • Resets `node[DOM_STASH][0] = 0` hook cursor before invoking component
        │       • Reconciles children using adaptive key indexing:
        │           - Starts with a linear scan over `oldVChildren` (zero Map allocation!)
        │           - Lazily builds `Map` via `indexChildrenByKey()` ONLY when scan steps
        │             exceed `2 * oldVChildren.length`
        │           - Falls back to linear matching when duplicate keys or unkeyed items appear
        │           - Preserves removal order for unmounted children
        │       • Pops `buildDataStack` in `finally`
        │
        ├─► 3. Commit DOM Mutations (`apply` + `applyProps`)
        │       • Inserts, moves, and removes real DOM nodes
        │       • Patches DOM attributes/properties (`applyProps` avoids upfront regex checks;
        │         catches `DOMException('InvalidCharacterError')` lazily on invalid names)
        │
        └─► 4. Phased Effect Flushing
                • Phase A (synchronous, immediately after patch): `useInsertionEffect`
                • Phase B (synchronous, before browser paint):    `useLayoutEffect`
                • Phase C (deferred via `requestAnimationFrame`): `useEffect`
```

### Adaptive Key Indexing Explained

Most JSX elements in real applications have 1–6 static children (e.g., `<header>`, `<main>`, `<footer>`, or a button with an icon and label). Unconditionally allocating a `new Map()` on every sibling reconciliation pass wastes heap memory and GC cycles on static subtrees. Conversely, purely linear child scanning degrades to $O(n^2)$ when reordering a 500-row keyed table.

`build()` in `src/jsx/dom/render.ts` adapts dynamically to the workload:

1. Begins scanning `oldVChildren` linearly with a step counter.
2. As long as total scan steps stay at or below `2 * oldVChildren.length`, zero `Map` objects are allocated.
3. The moment scan steps exceed `2 * oldVChildren.length` (indicating large reorderings or insertions/deletions in big lists), `build()` calls `indexChildrenByKey()` to index remaining keyed siblings into a `Map` for $O(1)$ lookups.
4. If duplicate keys or unkeyed elements are encountered, it falls back cleanly to linear matching while preserving deterministic removal order so unmount cleanups fire predictably.

### Microtask Coalescing and `flushSync`

When a click handler calls three setters back to back:

```tsx
const handleSubmit = () => {
  setLoading(true)
  setError(null)
  setStep((s) => s + 1)
}
```

Each setter invokes `update(context, node)`. Rather than re-rendering the DOM three times synchronously:
- `update()` registers the target `NodeObject` in `updateMap` and schedules a microtask flush.
- Subsequent `update()` calls for the same `NodeObject` before the microtask runs cancel the superseded pending entry so the component renders **once** with all three updates applied.
- When callers explicitly need immediate DOM measurements (for example, scrolling a newly appended chat message into view or syncing third-party DOM libraries), wrapping the setter in `flushSync(() => setItems(...))` bypasses microtask batching and executes reconciliation and DOM patching synchronously.

### Phased Effect Order

After DOM mutations are committed, effects flush in three distinct phases matching browser paint expectations without requiring a heavy scheduler:

| Effect Hook | Execution Timing | Intended Use |
|---|---|---|
| `useInsertionEffect` | Synchronously right after DOM patch, before layout effects | Injecting dynamic `<style>` rules before layout reads |
| `useLayoutEffect` | Synchronously after DOM patch, before browser paint | Measuring `getBoundingClientRect()`, synchronous scroll/focus adjustments |
| `useEffect` | Deferred asynchronously via `requestAnimationFrame` | Subscriptions, timers, network fetches, analytics |

---

## Roots and Hydration Semantics (`src/jsx/dom/client.ts`)

`hono/jsx/dom/client` exposes React-compatible `createRoot(container)` and `hydrateRoot(container, initialChildren)` entry points:

```tsx
/** @jsxImportSource hono/jsx/dom */
import { createRoot } from 'hono/jsx/dom/client'

const root = createRoot(document.getElementById('app')!)
root.render(<App initialCount={0} />)

// Later, tear down and clean up all effects:
root.unmount()
// Calling `root.render(...)` again now throws:
//   Error: Cannot update an unmounted root
```

### Implementation Details and Hydration Caveat

- **`useState`-backed host wrapper:** Internally, `createRoot()` wraps the mounted tree in a tiny host component backed by `useState`, so subsequent `root.render(<NextTree />)` calls flow through the exact same microtask-coalesced reconciler as normal component state updates.
- **Unmounted root guard:** Calling `root.unmount()` tears down the mounted tree, runs all effect cleanups, and marks the root unmounted. Any subsequent `root.render(...)` throws `new Error('Cannot update an unmounted root')`.
- **Important `hydrateRoot()` behavior:** In `hono/jsx/dom`, `hydrateRoot(container, initialChildren)` delegates directly to `createRoot(container).render(initialChildren)` and replaces existing container children via `container.replaceChildren(fragment)` rather than attaching event listeners in place onto existing SSR DOM nodes. Keep this in mind when designing client islands:
  - Mount islands onto scoped wrapper elements (`<div id="cart-island">`) rather than hydrating `document.body` if third-party scripts mutate sibling DOM nodes outside Hono's subtree.
  - Because `replaceChildren` swaps the subtree cleanly on boot, avoid storing un-serialized transient browser state (like unsaved `<input>` focus inside an island) across initial mount before the bundle loads.

---

## Hook Architecture and Form Action Serialization

Hono shares one universal hook module (`src/jsx/hooks/index.ts`) across SSR (`hono/jsx`) and client DOM rendering (`hono/jsx/dom`), paired with client-only form and transition hooks in `src/jsx/dom/hooks/index.ts`.

### Per-Node `DOM_STASH` Slots and SSR Degradation

During client rendering, `build()` pushes `[context, node]` onto `buildDataStack` before calling a function component:

```text
  node[DOM_STASH] = [
    cursorIndex,           // [0]: incremented on each hook call, reset to 0 before render
    [                      // [1]: slot arrays storing per-hook state directly on the VDOM node
      [state, setState],   //   slot 0: useState
      [deps, cleanup],     //   slot 1: useEffect
      { current: null },   //   slot 2: useRef
    ]
  ]
```

This layout eliminates any external hook-instance table and ties hook memory lifetime directly to VDOM node retention. Because hooks index into `node[DOM_STASH][1]` by the incrementing `node[DOM_STASH][0]` cursor, **hook call order inside a component must remain unconditional across renders** (never call hooks inside `if` branches or loops).

When the exact same component executes during server-side string rendering (`hono/jsx`), `buildDataStack` is empty (`buildDataStack.at(-1)` is `undefined`):
- **`useState`, `useReducer`, `useEffect`, `useLayoutEffect`, `useMemo`, `useCallback`, `useRef`:** Gracefully return stateless SSR defaults (initial state value, no-op setters/effects, memoized value) without requiring `typeof window !== 'undefined'` checks in universal components.
- **`useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot?)`:** Intentionally **throws** during SSR if `getServerSnapshot` is omitted, preventing silent hydration mismatches when subscribing to browser-only stores. On the client, note that `useSyncExternalStore` manages subscription changes carefully rather than tearing down via an effect cleanup during render (which would leave an unsubscribed window between render and effect flush).
- **`use(promiseOrContext)`:** When passed a `Promise`, caches settled outcomes (fulfilled value or rejection reason) in `resolvedPromiseValueMap` (`WeakMap`) and throws pending promises upward so the nearest `<Suspense>` boundary catches and retries upon resolution.

### Serialized Form Actions (`useActionState`, `useOptimistic`, `useFormStatus`)

Modern form UIs frequently fire overlapping asynchronous submissions (rapid button clicks, optimistic list mutations, pending spinners). Without serialization, an earlier slow network request resolving after a later fast request overwrites newer UI state; and if a failed action creates an unhandled rejected promise, browsers emit `unhandledrejection` errors.

Client-only form hooks in `src/jsx/dom/hooks/index.ts` solve both problems structurally:

1. **Sequential promise queue in `useActionState()`:**
   - Maintains a per-hook promise queue for dispatched actions.
   - When the queue is idle, a dispatched action starts immediately.
   - When an action is already in flight, subsequent dispatches chain onto the tail of the queue—passing each settled action's returned state as the `prevState` argument into the next queued action in strict FIFO order.
2. **Rejection-safe action tracking in `registerAction()` & `useOptimistic()`:**
   - Every in-flight form action is registered in a tracking set and removed upon settlement using **`.then(remove, remove)`**—**never `.finally(remove)`**.
   - Why `.then(remove, remove)` matters: `promise.finally(fn)` returns a *new* derived promise that rejects whenever `promise` rejects, triggering spurious `UnhandledPromiseRejection` errors if nothing awaits the cleanup chain. `.then(remove, remove)` handles both fulfillment and rejection cleanly so the tracking promise always resolves.
   - `useOptimistic()` waits for `Promise.allSettled(actions)` before reverting temporary optimistic state back to the canonical committed state—guaranteed to settle cleanly even when one or more submissions reject.

```tsx
/** @jsxImportSource hono/jsx/dom */
import { useActionState, useOptimistic, useFormStatus } from 'hono/jsx/dom'

function SubmitButton() {
  const { pending } = useFormStatus()
  return <button type="submit" disabled={pending}>{pending ? 'Saving...' : 'Add Item'}</button>
}

export function TodoForm({ initialItems }: { initialItems: string[] }) {
  const [items, submitAction] = useActionState(
    async (prevItems: string[], formData: FormData) => {
      const title = String(formData.get('title') ?? '').trim()
      if (!title) return prevItems
      await fetch('/api/todos', { method: 'POST', body: formData })
      return [...prevItems, title]
    },
    initialItems
  )

  const [optimisticItems, addOptimistic] = useOptimistic(
    items,
    (current: string[], nextTitle: string) => [...current, `${nextTitle} (saving...)`]
  )

  return (
    <form
      action={async (formData) => {
        const title = String(formData.get('title') ?? '').trim()
        if (title) addOptimistic(title)
        await submitAction(formData)
      }}
    >
      <input name="title" placeholder="New task" />
      <SubmitButton />
      <ul>
        {optimisticItems.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </form>
  )
}
```

---

## Bridging SSR and Client DOM via Internal Symbols

Four foundational JSX primitives—`Style`, `Context.Provider`, `ErrorBoundary`, and `Suspense`—must work seamlessly during both string-buffered SSR (`src/jsx/`) and live browser DOM reconciliation (`src/jsx/dom/`), yet their execution models are completely different.

Rather than scattering `typeof document !== 'undefined'` checks across SSR files (which would drag browser DOM code into server bundles), Hono bridges SSR and client implementations through three internal symbols defined in `src/jsx/constants.ts`:

- **`DOM_RENDERER`:** Attaches a client-specific DOM component implementation onto an SSR component so `build()` dispatches directly to the DOM override.
- **`DOM_INTERNAL_TAG`:** Marks lightweight structural sentinel nodes executed inline during `build()` traversal (used to push/pop context values without emitting real DOM elements).
- **`DOM_ERROR_HANDLER`:** Attaches an error/suspension interceptor onto a VDOM node (such as a `Fragment`) that catches thrown errors or promises from descendants during `build()`.

```text
  Shared JSX Component (<Style />, <Ctx.Provider />, <ErrorBoundary />, <Suspense />)
        │
        ├── Under SSR (`src/jsx/base.ts`):
        │     Executes pure string-buffer / async streaming implementation
        │     (zero browser DOM code bundled!)
        │
        └── Under Client (`src/jsx/dom/render.ts`):
              `build()` inspects internal symbols (`DOM_RENDERER`,
              `DOM_INTERNAL_TAG`, `DOM_ERROR_HANDLER`) and executes the
              DOM-native override under `src/jsx/dom/`!
```

### 1. Client Scoped CSS (`src/jsx/dom/css.ts`)

`createCssJsxDomObjects()` shares the exact same hashing and sanitization kernel (`src/helper/css/common.ts`) as SSR so class names match identically across server and client, and attaches its client `<Style />` renderer via `[DOM_RENDERER]`:

- Locates `document.querySelector('style#<id>').sheet` and inserts new CSS rules incrementally via **`CSSStyleSheet.insertRule()`** rather than rewriting `style.textContent` (avoiding browser re-parsing of the entire stylesheet on every update).
- Tracks already-inserted rules in a per-sheet `addedStyles` `Set` so re-renders never duplicate rules.
- If a component computes styles before `<Style />` has mounted in the DOM, `createCssJsxDomObjects()` defers rule insertion into a microtask until the `<style>` sheet is available.

### 2. Client Context Stack Safety (`src/jsx/dom/context.ts`)

In `src/jsx/dom/context.ts`, `createContext()` renders `<Ctx.Provider value={v}>` by wrapping children between two `[DOM_INTERNAL_TAG]` sentinel nodes:

1. **Push sentinel:** Pushes `v` onto the context's client stack before reconciling children.
2. **Children + `[DOM_ERROR_HANDLER]` guard:** If any descendant throws an exception or suspends by throwing a `Promise`, the `[DOM_ERROR_HANDLER]` guard pops `v` cleanly before re-throwing so the client context stack never corrupts.
3. **Pop sentinel:** Pops `v` after normal child reconciliation completes.

### 3. Strict `ErrorBoundary` vs. `Suspense` Discrimination (`src/jsx/dom/components.ts`)

Both `ErrorBoundary` and `Suspense` in `src/jsx/dom/components.ts` attach `[DOM_ERROR_HANDLER]` onto a `Fragment`, and strictly discriminate thrown values via **`err instanceof Promise`**:

| Component | When `err instanceof Promise` | When `!(err instanceof Promise)` (Real Error) |
|---|---|---|
| **`Suspense`** | Catches the pending promise, renders `fallback`, and triggers re-render when the promise settles | Re-throws immediately so an outer `ErrorBoundary` handles the real exception |
| **`ErrorBoundary`** | Re-throws immediately so an outer `Suspense` catches the suspension | Catches the error, invokes `onError`, and renders `fallback` / `fallbackRender` |

**Falsy fallback detail in `Suspense`:** `build()` treats a falsy return value from `[DOM_ERROR_HANDLER]` as "error not handled, continue bubbling upward." Consequently, `Suspense` wraps falsy fallbacks such as `fallback={null}` or `fallback={false}` inside `jsx(Fragment, { children: fallback })` so `build()` recognizes the suspension as handled and renders nothing until the promise resolves.

---

## Testing and Troubleshooting `hono/jsx/dom`

Because `update()` batches state changes into a microtask and `useEffect` flushes on `requestAnimationFrame`, browser and JSDOM/Happy-DOM unit tests must account for both phases:

```tsx
/** @jsxImportSource hono/jsx/dom */
import { createRoot } from 'hono/jsx/dom/client'
import { flushSync, useState, useEffect } from 'hono/jsx/dom'

it('flushes microtask updates and requestAnimationFrame effects predictably', async () => {
  const events: string[] = []
  let inc!: () => void

  function Counter() {
    const [count, setCount] = useState(0)
    inc = () => setCount((c) => c + 1)
    useEffect(() => {
      events.push(`effect:${count}`)
    }, [count])
    return <span id="count">{count}</span>
  }

  const container = document.createElement('div')
  const root = createRoot(container)
  root.render(<Counter />)

  // Option A: wait one microtask for coalesced DOM patch
  inc()
  await Promise.resolve()
  expect(container.querySelector('#count')?.textContent).toBe('1')

  // Option B: synchronous DOM patch via flushSync
  flushSync(() => inc())
  expect(container.querySelector('#count')?.textContent).toBe('2')

  // Wait for requestAnimationFrame before asserting useEffect side effects
  await new Promise((r) => requestAnimationFrame(r))
  expect(events.at(-1)).toBe('effect:2')

  root.unmount()
})
```

### Common Pitfalls

- **Assertion fails immediately after calling `setState` in a test:** `update()` coalesces updates in a microtask via `updateMap`. Either `await Promise.resolve()` or wrap the state update in `flushSync(...)`.
- **`useEffect` did not run yet after `await Promise.resolve()`:** `useEffect` is scheduled via `requestAnimationFrame` (while `useInsertionEffect` and `useLayoutEffect` run synchronously after DOM patch). Await an animation frame tick in tests.
- **`Error: Cannot update an unmounted root`:** An async callback (such as a `fetch` or `setTimeout`) called `root.render()` after `root.unmount()`. Cancel pending callbacks or track mounted state before re-rendering a root.
- **`useSyncExternalStore` throws on the server:** Supply the third `getServerSnapshot` argument whenever rendering a component using `useSyncExternalStore` under SSR.
- **`<Suspense fallback={null}>` falls through to outer `<ErrorBoundary>` in custom wrappers:** Always return a truthy VNode (such as `jsx(Fragment, { children: fallback })`) from custom `[DOM_ERROR_HANDLER]` implementations so `build()` treats the boundary as handled.

---

## Deep Dive: Prop Patching (`applyProps`), Portals, and Memoization

### Lazy Attribute Validation in `applyProps()`

Every DOM commit diffs old props against new props in `applyProps()` (`src/jsx/dom/render.ts`). Validating every attribute name up front with a regular expression on every render would penalize the 99.9% valid prop path (`class`, `id`, `data-*`, `aria-*`, `href`, `type`). Instead, `applyProps()`:

- Maps standard JSX prop aliases (`className` → `class`, `htmlFor` → `for`), converts camelCase `style` objects to CSS properties, handles boolean attributes and DOM property assignments (`value`, `checked`, `selected`), and registers/removes event listeners (`onClick`, `onInput`, etc.).
- Avoids upfront regex attribute-name checks; when an invalid attribute name is passed to `el.setAttribute(k, v)`, `applyProps()` catches `DOMException('InvalidCharacterError')` lazily so valid renders pay zero regex overhead.

### `createPortal()`, `memo()`, and View Transitions

- **`createPortal(children, container)`:** Reconciles `children` inside the caller's logical JSX component tree (preserving `Context` providers, `ErrorBoundary`, and `Suspense` ancestry) while mounting the resulting DOM nodes into an arbitrary external DOM container such as `document.body` for modals, popovers, or toast banners.
- **`memo(Component, propsAreEqual?)`:** Wraps a function component so `build()` skips reconciling its subtree when shallow prop comparison (or a custom comparator) returns `true`.
- **`useTransition()` & `useViewTransition()` / `startViewTransition()`:** Coordinates low-priority state transitions and integrates cleanly with the browser's `document.startViewTransition()` API (degrading safely when unsupported).

---

## Deep Dive: Composing `ErrorBoundary`, `Suspense`, `use()`, and `Context` Together

Because `ErrorBoundary` and `Suspense` strictly discriminate `err instanceof Promise` inside their `[DOM_ERROR_HANDLER]` hooks—and `Context.Provider` pairs `[DOM_INTERNAL_TAG]` push/pop sentinels with its own `[DOM_ERROR_HANDLER]` unwind guard—nested combinations stay predictable even when data fetches suspend or reject concurrently:

```tsx
/** @jsxImportSource hono/jsx/dom */
import { createContext, useContext, use, ErrorBoundary, Suspense } from 'hono/jsx/dom'
import { createRoot } from 'hono/jsx/dom/client'

type User = { id: string; name: string }
const ThemeContext = createContext<'light' | 'dark'>('light')

// Keep promise identity stable across retries so `resolvedPromiseValueMap` hits cache!
const userPromises = new Map<string, Promise<User>>()
function fetchUser(id: string): Promise<User> {
  let p = userPromises.get(id)
  if (!p) {
    p = fetch(`/api/users/${id}`).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`)
      return r.json() as Promise<User>
    })
    userPromises.set(id, p)
  }
  return p
}

function UserProfile({ id }: { id: string }) {
  const theme = useContext(ThemeContext)
  // First render: `use()` throws the pending Promise -> caught by <Suspense>,
  // while ThemeContext's [DOM_ERROR_HANDLER] pops cleanly so the context stack stays balanced!
  // On settle: outcome cached in `resolvedPromiseValueMap` (WeakMap);
  //   - fulfilled -> returns `User`
  //   - rejected  -> re-throws real Error -> skipped by <Suspense> -> caught by <ErrorBoundary>!
  const user = use(fetchUser(id))
  return <article data-theme={theme}>{user.name}</article>
}

export function mountProfile(container: HTMLElement, userId: string) {
  const root = createRoot(container)
  root.render(
    <ThemeContext.Provider value="dark">
      <ErrorBoundary fallback={<p role="alert">Could not load user profile.</p>}>
        {/* Falsy fallback (`null`) is safely wrapped in jsx(Fragment, { children: null }) */}
        <Suspense fallback={null}>
          <UserProfile id={userId} />
        </Suspense>
      </ErrorBoundary>
    </ThemeContext.Provider>
  )
  return root
}
```

### Trace of What Happens on Suspend vs. Reject

1. **Initial render (`fetchUser` pending):**
   - `ThemeContext.Provider`'s push sentinel pushes `'dark'`.
   - `UserProfile` calls `use(promise)` → throws the pending `Promise`.
   - `Suspense`'s `[DOM_ERROR_HANDLER]` checks `err instanceof Promise` (`true`), renders `jsx(Fragment, { children: null })` (truthy VNode, so `build()` treats the suspension as handled), and subscribes to the promise's settlement to trigger `update()`.
   - `ThemeContext.Provider`'s pop sentinel runs cleanly, keeping the context stack balanced.
2. **Promise rejects with `new Error('HTTP 500')`:**
   - `resolvedPromiseValueMap` records the rejection outcome and triggers a re-render.
   - `use(promise)` throws `Error('HTTP 500')`.
   - `Suspense` sees `err instanceof Promise` is **`false`** → re-throws immediately instead of hiding the failure behind a loading spinner.
   - `ErrorBoundary` sees `err instanceof Promise` is **`false`** → catches the error and renders `<p role="alert">Could not load user profile.</p>`.

### Reconciler Performance Checklist for Large Client Trees

| Guideline | Why It Matters in `src/jsx/dom/` |
|---|---|
| Provide stable, unique `key` props on dynamic lists (`items.map((item) => <Row key={item.id} />)`) | Allows `build()`'s adaptive `indexChildrenByKey()` `Map` optimization to engage when reordering large lists; avoids falling back to linear scans on duplicate or missing keys |
| Avoid creating new `Promise` instances inside render when calling `use()` | `use()` caches settled outcomes in `resolvedPromiseValueMap` (`WeakMap`) keyed by promise identity; recreating a promise every render causes an infinite suspend loop |
| Batch imperative updates naturally inside event handlers | Multiple `setState` calls on the same component coalesce into one render via `updateMap` microtask batching—reserve `flushSync()` strictly for synchronous DOM measurements |
| Keep `<Style />` mounted once near the root when using `hono/css` on the client | `createCssJsxDomObjects()` inserts rules incrementally via `CSSStyleSheet.insertRule()` and skips duplicates via its per-sheet `addedStyles` `Set` |
| Always call `root.unmount()` when destroying dynamically mounted islands | Triggers `useEffect` / `useLayoutEffect` cleanups and frees VDOM nodes (`DOM_STASH` slots) |

---

### Universal vs. Client-Only Hook Behavior Matrix

Every hook in `src/jsx/hooks/index.ts` and `src/jsx/dom/hooks/index.ts` follows a predictable SSR vs. browser contract:

| Hook | Source Module | Browser (`hono/jsx/dom`) | SSR (`buildDataStack` empty) |
|---|---|---|---|
| `useState` / `useReducer` | `src/jsx/hooks/index.ts` | Stored in `node[DOM_STASH][1]` slot; setter queues microtask via `updateMap` | Returns initial state + no-op setter |
| `useEffect` | `src/jsx/hooks/index.ts` | Deferred via `requestAnimationFrame`; cleanup runs before next effect & unmount | No-op |
| `useLayoutEffect` | `src/jsx/hooks/index.ts` | Runs synchronously after DOM commit, before browser paint | No-op |
| `useInsertionEffect` | `src/jsx/hooks/index.ts` | Runs synchronously right after DOM commit, ahead of `useLayoutEffect` | No-op |
| `useMemo` / `useCallback` | `src/jsx/hooks/index.ts` | Memoized in `DOM_STASH` slot across dependency arrays | Evaluates / returns directly |
| `useRef` / `useId` | `src/jsx/hooks/index.ts` | Mutable ref object / deterministic stable ID per node | Fresh ref / SSR ID |
| `use(promiseOrCtx)` | `src/jsx/hooks/index.ts` | Caches settled outcome in `resolvedPromiseValueMap` (`WeakMap`); throws pending promise to `Suspense` | Resolves or reads context |
| `useSyncExternalStore` | `src/jsx/hooks/index.ts` | Subscribes without leaving unsubscribed render-to-effect gaps when `subscribe` changes | Returns `getServerSnapshot()`; **throws** if `getServerSnapshot` is omitted |
| `useActionState` | `src/jsx/dom/hooks/index.ts` | Serializes overlapping form actions FIFO via per-hook promise queue | Client-only form hook |
| `useOptimistic` / `useFormStatus` | `src/jsx/dom/hooks/index.ts` | Tracks actions in `registerAction()` via `.then(remove, remove)` (never `.finally()`); reverts after `Promise.allSettled(actions)` | Client-only form hooks |

#### Why `useSyncExternalStore` Avoids Render-Time Cleanup Swaps

When a caller passes a new `subscribe` function across renders, naively tearing down the previous subscription via a returned effect cleanup during render creates an unsubscribed gap between render and effect flush—during which external store mutations would be missed completely. `useSyncExternalStore` in `src/jsx/hooks/index.ts` manages subscription updates cleanly across commits so external store notifications never drop between renders, and throws eagerly on SSR if `getServerSnapshot` is missing so server/client state cannot silently diverge.

---

## See Also

- [JSX Subsystem](jsx.md) — Server-side `StringBuffer` pipeline, `<Suspense>` streaming SSR, and hybrid islands pattern
- [CSS, WebSockets, ConnInfo, Handler Composition, and Content Negotiation Helpers](streaming-and-websockets.md) — Shared `src/helper/css/common.ts` hashing and SSR `<Style />` emission
- [Testing, Debugging, and Verification Guide](../testing.md) — Running Vitest suites locally with `vitest.local.mjs`
