# JSX SSR & DOM Rendering

Covers: `src/jsx/**`

Default HTML escaping with raw() sentinels and async provider context isolation.

---

### Async JSX providers isolate context values per render tree

### Context

Hono supports async server components and streaming SSR (`renderToReadableStream` / `Suspense`). Multiple requests render concurrently on the same single-threaded JS isolate; if `Context.Provider` mutates a shared global value stack across `await` boundaries, one user's session or locale leaks into another user's HTML response.

### Decision

`Context.Provider` and async JSX rendering under `src/jsx/**` MUST isolate provider values per render tree and per async branch (snapshotting/restoring or keying state by the render-tree context object rather than mutating a shared module-level stack across `await` points).

### Why

- Concurrent SSR requests interleave at every `await`; tree-isolated provider state prevents cross-request data leaks.
- Keying async callbacks by a unique per-tree `context` object (`WeakMap`) also prevents memory leaks once rendering completes.
- Rejected: pushing/popping a single global array around async component execution — breaks immediately under concurrent `Promise.all` or interleaved requests.

### Consequences

- Any new JSX hook, context helper, or streaming renderer in `src/jsx/**` must include a concurrency test verifying two interleaved async renders never observe each other's provider values.

### Reuse

Follow the isolated provider value handling in `src/jsx/context.ts` and per-tree context objects in `src/jsx/streaming.ts`.

- **Applies to:** `src/jsx/**`

---

### JSX and HTML helpers escape strings by default unless tagged with raw()

### Context

Hono's built-in JSX runtime and `html` tagged template render server-side HTML strings directly into `Response` bodies. Failing to escape interpolated strings causes XSS, while accidentally treating plain objects as iterable child arrays corrupts rendering or exposes unexpected properties.

### Decision

All string interpolation in `src/jsx/**` and `src/utils/html.ts` MUST HTML-escape `& < > ' "` unless the value is explicitly marked as `HtmlEscapedString` (`isEscaped === true`) via `raw()` from `src/utils/html.ts`. Child traversal MUST treat only genuine arrays (`Array.isArray`) as child lists — never arbitrary plain objects — and `StringBuffer` assembly MUST flush `HtmlEscapedCallback` hooks through `HtmlEscapedCallbackPhase`.

### Why

- Escaping by default with an explicit `raw()` opt-out makes XSS impossible by accident in JSX and `html` templates.
- Checking `Array.isArray` avoids misinterpreting plain object children as array-like collections.
- Rejected: trusting a custom `toString()` or `__html` convention without the `isEscaped` marker — weakens the boundary between trusted markup and user data.

### Consequences

- Any new JSX intrinsic helper or HTML template utility must pass untrusted text through `escapeToBuffer` / `stringBufferToString` and only bypass escaping via `raw()`.

### Reuse

Use `raw`, `HtmlEscapedString`, `HtmlEscapedCallbackPhase`, and `stringBufferToString` from `src/utils/html.ts`.

- **Applies to:** `src/jsx/**`, `src/utils/html.ts`
