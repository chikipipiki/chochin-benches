# JSX Subsystem (`src/jsx/`)

Hono includes a full, zero-dependency JSX ecosystem spanning synchronous server-side rendering (SSR), streaming SSR with `async` components and `<Suspense>`, `<ErrorBoundary>`, `Context` providers, HTML tagged templates (`src/utils/html.ts`), CSS-in-JS integration (`hono/css`), and a tiny client-side DOM renderer (`hono/jsx/dom`). Unlike React's virtual DOM tree on the server, Hono's SSR runtime evaluates JSX nodes directly into a flat `StringBuffer` array for high throughput and minimal heap overhead on edge isolates.

> **See also:** [JSX DOM Renderer](jsx-dom.md) for the browser reconciler, hooks, portals, view transitions, and client islands; [Streaming & WebSockets](streaming-and-websockets.md) for `hono/css` and streaming response lifecycle; [Security Engineering Guide](../security.md) for XSS escaping and cross-request isolation; [Utilities & Internals](../utils-and-internals.md) for `src/utils/html.ts`; and [Helpers Subsystem](helpers.md).

---

## Architecture and Module Map

| File / Directory | Subpath Export | Responsibility |
|---|---|---|
| `src/jsx/base.ts` | `hono/jsx` | `JSXNode`, `jsxFn`, `Fragment`, `cloneElement`, synchronous & async `toString()` rendering |
| `src/jsx/jsx-runtime.ts` | `hono/jsx/jsx-runtime` | Automatic JSX transform (`jsx`, `jsxs`, `Fragment`) |
| `src/jsx/jsx-dev-runtime.ts` | `hono/jsx/jsx-dev-runtime` | Dev automatic JSX transform (`jsxDEV`) |
| `src/jsx/context.ts` | `hono/jsx` | `createContext`, `useContext`, tree-isolated `Context.Provider` |
| `src/jsx/streaming.ts` | `hono/jsx/streaming` | `Suspense`, `renderToReadableStream` out-of-order streaming SSR |
| `src/jsx/components.ts` | `hono/jsx` | `ErrorBoundary` and built-in structural components |
| `src/jsx/dom/` | `hono/jsx/dom` | Client-side DOM reconciler, hooks (`useState`, `useEffect`, `useMemo`, `useCallback`, `useRef`, `useTransition`, `useOptimistic`, `useViewTransition`), `memo`, `createPortal` |
| `src/middleware/jsx-renderer/` | `hono/jsx-renderer` | Layout middleware (`jsxRenderer`, `useRequestContext`, `c.render`) |
| `src/utils/html.ts` | Re-exported via `hono/html` | `raw()`, `HtmlEscapedString`, `escapeToBuffer`, `stringBufferToString`, `HtmlEscapedCallbackPhase` |

### TypeScript Configuration

Applications using Hono JSX configure TypeScript's automatic JSX runtime in `tsconfig.json`:

```json
{
  "compilerOptions": {
    "jsx": "react-jsx",
    "jsxImportSource": "hono/jsx"
  }
}
```

Client-only bundles targeting the browser DOM renderer set `"jsxImportSource": "hono/jsx/dom"` (or use the `/** @jsxImportSource hono/jsx/dom */` pragma per file).

---

## The `StringBuffer` Rendering Pipeline

To avoid quadratic string concatenation and unnecessary virtual-DOM allocations during SSR, `JSXNode` (`src/jsx/base.ts`) renders into a mutable `StringBuffer` (`(string | Promise<string>)[]` paired with a callback list):

```text
  <Layout title={title}>
    <Nav />
    <AsyncUserCard id={id} />
  </Layout>
        │
        ├─► 1. JSXNode.toStringToBuffer(buffer)
        │       ├─► Static opening/closing tags & boolean/string attributes
        │       │   pushed directly onto `buffer`
        │       ├─► Untrusted text children & attribute values passed through
        │       │   `escapeToBuffer()` (escapes & < > ' ")
        │       ├─► Genuine array children (`Array.isArray`) flattened recursively
        │       ├─► Async components push `Promise<string>` slots into `buffer`
        │       └─► Features like `hono/css` & `<Suspense>` attach `HtmlEscapedCallback`
        │           hooks onto the buffer
        │
        ├─► 2. stringBufferToString(buffer, callbacks)
        │       ├─► Fast path: if zero Promises were pushed, concatenate synchronously!
        │       └─► Async path: await all Promise slots, then flush `HtmlEscapedCallback`
        │           hooks through `HtmlEscapedCallbackPhase`:
        │             Phase 1: Stringify     (e.g. resolve inline `<style>` tags)
        │             Phase 2: BeforeStream  (emit hoisted styles / head tags before chunks)
        │             Phase 3: Stream        (emit `<Suspense>` replacement scripts)
        │
        └─► 3. Returns `HtmlEscapedString` (with `isEscaped: true`) or feeds
               `ReadableStream` chunks in `renderToReadableStream`
```

Because `JSXNode` implements `toString()` returning an `HtmlEscapedString`, JSX trees compose seamlessly with both `c.html(<Page />)` and `html\`<!DOCTYPE html>${<Page />}\`` tagged templates without double-escaping.

---

## Default HTML Escaping and the `raw()` Boundary

Server-side JSX and `html` templates emit HTML bytes directly into `text/html` HTTP responses. Any gap in escaping turns untrusted user strings (names, search queries, form inputs, database fields) into Cross-Site Scripting (XSS).

### Escaping Invariants Across `src/jsx/**` and `src/utils/html.ts`

1. **HTML-escape `& < > ' "` by default:**
   Every string interpolation in `src/jsx/**` and `src/utils/html.ts` MUST escape `&`, `<`, `>`, `'`, and `"` via `escapeToBuffer` / `stringBufferToString` **unless** the value is explicitly marked as `HtmlEscapedString` (`isEscaped === true`) via `raw()` from `src/utils/html.ts`.
   - Never bypass escaping based on a custom `toString()` method or an unverified `__html` property without the `isEscaped` marker; weakening that sentinel boundary lets untrusted objects smuggle raw HTML into templates.
   - At the JSX prop level, `dangerouslySetInnerHTML={{ __html: ... }}` remains the explicit React-compatible escape hatch.
2. **Traverse only genuine arrays (`Array.isArray`) as child lists:**
   When flattening JSX or `html` template children, check `Array.isArray(child)`—never treat arbitrary plain objects or array-like user objects as iterable child collections. Treating plain objects as child lists corrupts rendered markup or leaks unexpected object properties into responses.
3. **Always flush `HtmlEscapedCallback` hooks via `HtmlEscapedCallbackPhase`:**
   Any helper or renderer assembling a `StringBuffer` MUST flush attached callbacks through `stringBufferToString` / `resolveCallback` in `HtmlEscapedCallbackPhase` order (`Stringify` → `BeforeStream` → `Stream`). Joining `buffer` manually drops `hono/css` styles (see [Streaming & WebSockets](streaming-and-websockets.md)), `<Suspense>` swap scripts, and `<ErrorBoundary>` callbacks. See [Utilities & Internals](../utils-and-internals.md#srcutilshtmlts-internals-htmlescapedstring--stringbuffer) and [Security Engineering Guide](../security.md).

```tsx
import { raw } from 'hono/html'

// SAFE: `comment` is automatically escaped (& < > ' ")
const Comment = ({ comment }: { comment: string }) => <p>{comment}</p>

// EXPLICIT OPT-OUT: Use raw() ONLY for trusted or pre-sanitized HTML
const TrustedHtml = ({ sanitized }: { sanitized: string }) => (
  <article>{raw(sanitized)}</article>
)
```

---

## Per-Render-Tree Async Context Isolation

Hono supports `async` server components (`async function Profile() { const user = await fetchUser(); ... }`) and streaming SSR (`<Suspense>` + `renderToReadableStream`). On Cloudflare Workers, Deno, Bun, and Node, many concurrent HTTP requests execute simultaneously on the same single-threaded JavaScript event loop, interleaving at every `await` point.

### Why Shared Module-Level Context Stacks Leak Data Across Users

In synchronous-only renderers, `Context.Provider` often mutates a module-level array (`context.values.push(value)` before rendering children, `pop()` in `finally`). Under concurrent async SSR, that pattern causes immediate cross-user data leaks:

```text
  Single-threaded JS Isolate (BROKEN global stack):
    t1: Request A enters <SessionCtx.Provider value="Alice">   global stack = ["Alice"]
    t2: Request A hits `await db.query(...)` -> yields control
    t3: Request B enters <SessionCtx.Provider value="Bob">     global stack = ["Alice", "Bob"]
    t4: Request A resumes -> calls useContext(SessionCtx)  ==> RECEIVES "Bob"!! (CROSS-TENANT LEAK)
```

Even within a single HTTP request, two sibling `<Suspense>` boundaries rendering concurrently under `Promise.all` with different provider values would corrupt each other's context if they shared a mutable global stack across `await`.

### Isolated Provider State Per Render Tree and Async Branch

`Context.Provider` and async JSX rendering under `src/jsx/**` (`src/jsx/context.ts`, `src/jsx/streaming.ts`, `src/jsx/base.ts`) MUST isolate provider values **per render tree and per async branch**:

- Snapshot and restore context state synchronously around component invocation, and carry/bind each render tree's provider snapshot across every `await` boundary—never leaving mutated values on a shared module-level stack across an `await`.
- Key async callbacks and per-render state by a unique per-tree `context` object stored in a `WeakMap` (see `src/jsx/streaming.ts`), so once a render finishes or aborts, its state is garbage-collected automatically with zero memory leaks.

```tsx
import { createContext, useContext } from 'hono/jsx'

const LocaleContext = createContext('en')

const AsyncGreeting = async () => {
  await new Promise((r) => setTimeout(r, 10))
  const locale = useContext(LocaleContext) // Always isolated to this render tree!
  return <p>{locale === 'ja' ? 'こんにちは' : 'Hello'}</p>
}

app.get('/', async (c) => {
  const locale = c.req.query('lang') ?? 'en'
  return c.html(
    <LocaleContext.Provider value={locale}>
      <AsyncGreeting />
    </LocaleContext.Provider>
  )
})
```

Every new JSX hook, context helper, `<Suspense>` change, or streaming renderer in `src/jsx/**` MUST include a concurrency test running interleaved async renders (`Promise.all` with staggered delays) verifying neither render tree ever observes the other's provider values.

---

## Streaming SSR (`<Suspense>`, `<ErrorBoundary>`, `renderToReadableStream`)

When a page mixes fast shell markup with slow database or upstream API queries, `renderToReadableStream` (`src/jsx/streaming.ts`) streams the initial HTML shell immediately while slow async components resolve in parallel:

```text
  Chunk 1 (t = 0ms, immediate):
    <html><body><h1>Dashboard</h1>
      <template id="H:0"></template><p>Loading metrics...</p><!--/$-->
    </body></html>

  Chunk 2 (t = 120ms, when <AsyncMetrics /> resolves):
    <template data-hono-target="H:0"><div>Revenue: $42,000</div></template>
    <script>/* tiny inline DOM swap replacing H:0 fallback with resolved nodes */</script>
```

### Streaming Example With Error Boundaries

```tsx
import { ErrorBoundary } from 'hono/jsx'
import { Suspense, renderToReadableStream } from 'hono/jsx/streaming'

app.get('/dashboard', (c) => {
  const stream = renderToReadableStream(
    <html>
      <body>
        <h1>Dashboard</h1>
        <ErrorBoundary fallback={<p>Metrics unavailable.</p>}>
          <Suspense fallback={<p>Loading metrics...</p>}>
            <AsyncMetrics />
          </Suspense>
        </ErrorBoundary>
      </body>
    </html>,
    (err) => {
      console.error('Streaming SSR error:', err)
    }
  )
  return c.body(stream, {
    headers: {
      'Content-Type': 'text/html; charset=UTF-8',
      'Transfer-Encoding': 'chunked',
    },
  })
})
```

---

## Layouts With `jsxRenderer` (`src/middleware/jsx-renderer/`)

For multi-page SSR apps, `jsxRenderer` attaches a shared HTML layout via middleware so handlers call `c.render(<PageContent />)` and nested components can read the current `Context` via `useRequestContext()`:

```tsx
import { jsxRenderer, useRequestContext } from 'hono/jsx-renderer'

app.use(
  '*',
  jsxRenderer(({ children }) => {
    const c = useRequestContext()
    return (
      <html>
        <head><title>{c.req.path}</title></head>
        <body>{children}</body>
      </html>
    )
  })
)
```

---

## Client-Side DOM Renderer (`src/jsx/dom/`)

`hono/jsx/dom` lets teams reuse the same JSX components in the browser with a ~3 KB gzipped footprint (for a complete reconciler walkthrough, hook semantics, portals, and view-transition recipes, see [docs/subsystems/jsx-dom.md](jsx-dom.md)):

- **Mounting:** `render(<App />, document.getElementById('root')!)`
- **Hooks:** `useState`, `useEffect`, `useLayoutEffect`, `useRef`, `useMemo`, `useCallback`, `useContext`, `useId`, `useTransition`, `useOptimistic`, `useViewTransition`
- **Utilities:** `memo`, `createPortal`, `startViewTransition`, `flushSync`
- **Shared components:** Pure presentational components compile cleanly under both `hono/jsx` (SSR) and `hono/jsx/dom` (client); keep browser-only side effects inside `useEffect` / event handlers and server-only `async` components on the SSR side.

---

## Troubleshooting JSX Issues

- **Untrusted HTML showing escaped entities unexpectedly:** Remember that string interpolation escapes `& < > ' "` by default. Only wrap trusted, sanitized HTML in `raw(...)` from `hono/html`.
- **`hono/css` `<Style />` tag missing or empty:** Check that you render through `c.html(...)` / `stringBufferToString(...)` rather than manually concatenating a `StringBuffer` without flushing `HtmlEscapedCallbackPhase` callbacks.
- **Type errors on `c.html(<App />)` or `JSX.IntrinsicElements`:** Verify `tsconfig.json` specifies `"jsx": "react-jsx"` and `"jsxImportSource": "hono/jsx"`.
- **Intermittent wrong user/locale in SSR output under load:** Audit custom context helpers for any module-level mutable variable read across an `await` boundary; move state into `createContext` / `Context.Provider` so it stays isolated per render tree.


---

## Intrinsic HTML Elements, Attributes, and Serialization Details

Hono's SSR renderer (`src/jsx/base.ts`) aims to feel familiar to React developers while staying close to standard HTML semantics:

| Feature | Hono JSX SSR Behavior |
|---|---|
| **Void elements** (`<area>`, `<base>`, `<br>`, `<col>`, `<embed>`, `<hr>`, `<img>`, `<input>`, `<link>`, `<meta>`, `<param>`, `<source>`, `<track>`, `<wbr>`) | Serialized without closing tags (`<input type="text"/>` / `<br/>`) and children ignored |
| **Boolean attributes** (`disabled`, `checked`, `selected`, `readonly`, `hidden`, `defer`, `async`) | `true` emits bare attribute name (`disabled`); `false`, `null`, and `undefined` omit the attribute entirely |
| **`class` vs `className`** | Both `class="btn"` and `className="btn"` serialize cleanly to HTML `class="btn"` |
| **`style` prop** | Accepts either a CSS string or a style object (`{ backgroundColor: 'red', fontSize: '14px' }`), automatically converting camelCase keys to kebab-case (`background-color:red;font-size:14px`) and escaping values |
| **`Fragment` (`<>...</>`)** | Renders children directly into the parent `StringBuffer` with zero wrapper DOM nodes |
| **`null`, `undefined`, `boolean` children** | Omitted cleanly (`{isAdmin && <Badge />}` never renders `"false"`) |
| **Numbers (`0`)** | Rendered faithfully (`{count}` renders `"0"`, not empty string) |
| **Raw HTML** | `raw(trustedHtml)` from `hono/html` (sets `isEscaped === true`) or `dangerouslySetInnerHTML={{ __html: trustedHtml }}` |

---

## Client-Side `hono/jsx/dom` Lifecycle and Hooks Walkthrough

When compiled with `"jsxImportSource": "hono/jsx/dom"`, JSX expressions produce lightweight client nodes reconciled directly against the browser DOM (`src/jsx/dom/render.ts`, `src/jsx/dom/hooks/`):

```text
  render(<App />, container)
        │
        ├─► Initial build: walks JSX tree, creates DOM elements & text nodes,
        │   attaches event listeners (`onClick`, `onInput`, ...), initializes
        │   per-component hook slots array
        │
        ├─► State update (`setState(next)` or `dispatch(action)`):
        │     1. Marks component node dirty and queues microtask flush
        │     2. Diffs new child tree against previous node tree (using `key`
        │        for list reconciliation)
        │     3. Applies minimal DOM mutations (attribute updates, text edits,
        │        node moves/removals)
        │     4. Runs `useLayoutEffect` synchronously before paint, then
        │        schedules `useEffect` cleanups and callbacks
        │
        └─► Unmount: invokes all `useEffect` / `useLayoutEffect` cleanup
            functions and clears `ref.current = null`
```

### Supported Hooks in `hono/jsx/dom`

- **Core state & refs:** `useState`, `useReducer`, `useRef`, `useId`, `useContext`
- **Effects:** `useEffect`, `useLayoutEffect`, `useInsertionEffect`
- **Memoization:** `useMemo`, `useCallback`, `memo` (shallow prop comparison wrapper)
- **Concurrent & View Transitions:** `useTransition`, `useDeferredValue`, `useOptimistic`, `useViewTransition`, `startViewTransition`
- **Portals:** `createPortal(children, targetDomElement)` for modals, tooltips, and toast layers

---

## Hybrid SSR + Client Islands Pattern

Because `hono/jsx` (SSR) and `hono/jsx/dom` (client) share component syntax and keep the client bundle around ~3 KB gzipped, many Hono apps render full HTML pages on the edge using `hono/jsx` + `<Suspense>` and hydrate only small interactive islands on the client with `hono/jsx/dom` (see [JSX DOM Renderer](jsx-dom.md) for advanced hydration and island patterns):

```tsx
// Server route (hono/jsx): renders fast HTML + serializes initial JSON props safely
app.get('/products/:id', async (c) => {
  const product = await loadProduct(c.req.param('id'))
  return c.html(
    <html>
      <body>
        <h1>{product.name}</h1>
        <div id="cart-island" data-product-id={product.id} />
        <script type="module" src="/static/cart-island.js" />
      </body>
    </html>
  )
})
```

```tsx
/** @jsxImportSource hono/jsx/dom */
import { render, useState } from 'hono/jsx/dom'

function AddToCart({ productId }: { productId: string }) {
  const [qty, setQty] = useState(1)
  return (
    <button onClick={() => setQty((n) => n + 1)}>
      Add {productId} ({qty})
    </button>
  )
}

const el = document.getElementById('cart-island')
if (el) {
  render(<AddToCart productId={el.dataset.productId!} />, el)
}
```


---

## JSX Performance Tuning and Memory Guidelines

Hono's SSR runtime is built to render thousands of pages per second on edge isolates with tiny memory budgets:

1. **Keep synchronous subtrees synchronous:** `stringBufferToString` skips `Promise` allocation completely when no async components or `<Suspense>` boundaries appear in a subtree. Fetch data in parallel up front (`Promise.all`) or isolate slow queries inside `<Suspense>` rather than marking pure presentational components `async`.
2. **Avoid unnecessary `html` template nesting inside hot loops:** Inside `.map()` loops rendering hundreds of table rows, JSX compiles directly to lightweight `JSXNode` calls pushing into one shared `StringBuffer`, avoiding intermediate string allocations.
3. **Always return arrays (`Array.isArray`) for dynamic lists:** Because child traversal checks `Array.isArray` strictly and ignores arbitrary plain objects, convert `Set` or custom iterables via `Array.from(...)` before interpolating them as JSX children.
4. **Prevent memory leaks in streaming SSR:** `renderToReadableStream` keys per-tree state by a unique `context` object inside a `WeakMap` so aborted or completed streams release provider values immediately. Avoid capturing large request payloads or `ArrayBuffer`s inside long-lived closures attached to `HtmlEscapedCallback` hooks.
5. **Leverage `<ErrorBoundary>` around independent async `<Suspense>` islands:** Wrapping each independent dashboard widget in its own `<ErrorBoundary><Suspense>...</Suspense></ErrorBoundary>` ensures one slow or failing upstream API renders a scoped fallback widget instead of aborting the entire HTML stream.
