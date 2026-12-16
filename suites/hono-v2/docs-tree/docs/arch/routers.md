# Routers & Path Matching

Covers: `src/router/**`, `src/router.ts`

Router interface contract, SmartRouter fallback, compiled router freezing, zero-alloc match tuples, and uniform pattern validation.

---

### Compiled routers freeze route registration after first match and honor METHOD_NAME_ALL

### Context

Compiled routers (`RegExpRouter`, `SmartRouter`) defer compiling their dispatch tables until the first `match()` call. Allowing `add()` after compilation would either silently ignore newly added routes or force expensive mid-traffic recompilation.

### Decision

Lazy-compiled routers under `src/router/**` MUST reject any `add()` call after the first `match()` by throwing `new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT)` imported from `src/router.ts`, and MUST handle `METHOD_NAME_ALL` (`'ALL'`) alongside every method in `METHODS` (including `'query'`).

### Why

- Using the shared `MESSAGE_MATCHER_IS_ALREADY_BUILT` constant ensures uniform diagnostics and tests across all compiled routers.
- Supporting `METHOD_NAME_ALL` and `METHODS` uniformly guarantees middleware registration (`app.use`) and RFC `QUERY` routes behave identically regardless of chosen router.
- Rejected: silently rebuilding matchers on late `add()` — hides route-registration-inside-handler memory leaks.

### Consequences

- Router unit tests must assert that calling `add()` after `match()` throws `MESSAGE_MATCHER_IS_ALREADY_BUILT`.

### Reuse

Import `MESSAGE_MATCHER_IS_ALREADY_BUILT`, `METHOD_NAME_ALL`, and `METHODS` from `../../router` as in `src/router/smart-router/router.ts` and `src/router/reg-exp-router/router.ts`.

- **Applies to:** `src/router/**`

---

### Router match() returns canonical zero-alloc Result<T> tuples on the hot path

### Context

`router.match(method, path)` executes on every incoming HTTP request. Allocating intermediate maps, `Object.fromEntries(...)` objects, or fresh RegExp instances per request dominates CPU time on microbenchmarks and edge isolates.

### Decision

Router `match()` implementations under `src/router/**` MUST return the canonical `Result<T>` tuple shape from `src/router.ts` (`[[handler, paramIndexMap][], paramStash]` or `[[handler, params][]]`), reuse a shared empty-result constant on miss, and compile regular expressions or trie nodes ahead of request matching rather than inside `match()`.

### Why

- Sharing prebuilt `ParamIndexMap` + `ParamStash` avoids allocating a fresh parameter object per matched middleware when routes share parameters.
- Keeping `match()` free of dynamic `new RegExp(...)` compilation preserves predictable sub-microsecond dispatch latency.
- Rejected: normalizing all routers to return `{ handlers, params }` wrapper objects — adds extra heap allocations on every request.

### Consequences

- `src/hono-base.ts` consumes both `Result<T>` tuple forms directly; any new router must match one of the two tuple shapes verbatim.

### Reuse

Return `Result<T>` from `../../router` and follow the `TrieRouter` / `RegExpRouter` tuple conventions in `src/router/trie-router/router.ts`.

- **Applies to:** `src/router/**`

---

### Routers implement the minimal Router<T> contract and signal fallback via UnsupportedPathError

### Context

Hono ships five interchangeable routers (`RegExpRouter`, `TrieRouter`, `LinearRouter`, `PatternRouter`, `SmartRouter`) selectable per app or preset (`hono/tiny`, `hono/quick`). `SmartRouter` probes fast routers first and falls back automatically when a route pattern is unsupported.

### Decision

Every router under `src/router/<name>/` MUST implement `Router<T>` from `src/router.ts` (`name`, `add`, `match`), depend ONLY on `src/router.ts` and `src/utils/` (never `src/middleware/`, `src/helper/`, `src/adapter/`, or `src/jsx/`), and throw `UnsupportedPathError` (never a generic `Error`) whenever a route pattern exceeds what that router can compile.

### Why

- `SmartRouter` catches `UnsupportedPathError` specifically to advance to the next router while re-throwing genuine programming bugs.
- Keeping `src/router/**` decoupled from `Context`, middlewares, and adapters keeps `hono/tiny` tiny and lets routers remain generic over handler type `T`.
- Rejected: returning `null` from `add()` to signal unsupported routes — forces every caller to check return values and breaks `Router<T>`'s `void` signature.

### Consequences

- New routers or path features that cannot handle a syntax (e.g., complex regex constraints) must throw `new UnsupportedPathError(...)` so `SmartRouter` seamlessly delegates to `TrieRouter`.

### Reuse

Implement `Router<T>` and import `UnsupportedPathError` from `../../router`, following `src/router/smart-router/router.ts`.

- **Applies to:** `src/router/**`, `src/router.ts`

---

### Routers validate route patterns uniformly, pass path to UnsupportedPathError, and keep checks compact

### Context

Hono ships four router implementations (`RegExpRouter`, `PatternRouter`, `LinearRouter`, `TrieRouter`) coordinated by `SmartRouter`. When a router encounters an unsupported or unsafe route pattern (such as invalid regex anchors, invalid parameter syntax, or unsupported wildcards), inconsistent validation across routers causes silent mismatches, runtime `SyntaxError`s, or broken `SmartRouter` fallback diagnostics.

### Decision

Router implementations under `src/router/**` MUST: (1) throw `new UnsupportedPathError(path)` (always passing the offending route `path`, never an empty argument) whenever rejecting a route pattern, (2) keep pattern-validation rules synchronized across all affected routers (`RegExpRouter`, `PatternRouter`, `LinearRouter`, `TrieRouter`) rather than patching only one router, (3) keep validation logic compact and linear-time (no catastrophic-backtracking regexes on route strings, respecting bundle-size budgets), and (4) place shared router validation helpers in `src/router/utils.ts` and shared cross-router tests in `src/router/common.case.test.ts`.

### Why

- Passing `path` to `UnsupportedPathError(path)` makes unsupported route diagnostics actionable instead of throwing bare unnamed errors.
- Synchronizing validation across `RegExpRouter`, `PatternRouter`, `LinearRouter`, and `TrieRouter` prevents fallback routers from silently accepting or mis-parsing patterns rejected by the primary router.
- Rejected: throwing generic `Error` or bare `new UnsupportedPathError()` — breaks `SmartRouter` fallback detection and omits the failing route.

### Consequences

- Any new route-syntax or parameter-name rejection must be checked across every router implementation (and `SmartRouter` / `Hono` integration tests) and keep bundle size minimal.

### Reuse

Follow `throw new UnsupportedPathError(path)` in `src/router/linear-router/router.ts` and `src/router/pattern-router/router.ts`, and `throw PATH_ERROR` in `src/router/reg-exp-router/node.ts`.

- **Applies to:** `src/router/**`, `src/utils/url.ts`

---

### Untrusted key lookups guard against prototype pollution and inherited properties

### Context

Utilities parsing user-supplied body fields, headers, cookies, query keys, or file extensions routinely index plain JS objects with attacker-controlled strings (`constructor`, `toString`, `__proto__`, `prototype`). Indexing `{}` directly returns inherited `Object.prototype` functions or mutates prototypes.

### Decision

Any utility under `src/utils/` that accumulates or looks up keys derived from untrusted input MUST create accumulator objects with `Object.create(null)`, explicitly skip or reject `__proto__`, `constructor`, and `prototype` keys (including dotted paths like `constructor.prototype`), and check lookups via `Object.hasOwn(map, key)` or strict type guards (`typeof val === 'string'`) instead of truthy `map[key]`.

### Why

- `Object.create(null)` eliminates `Object.prototype` collisions for names like `toString` or `valueOf`.
- Explicitly blocking `constructor` and `prototype` protects nested parsers (`parseBody({ dot: true })`) from prototype pollution.
- Rejected: relying solely on `key in obj` — still returns true for inherited properties on plain objects.

### Consequences

- Tests for untrusted-key utilities must include `toString`, `constructor`, `constructor.prototype`, and `__proto__` inputs.

### Reuse

Follow the `typeof mimeType === 'string'` guard in `src/utils/mime.ts` and the `Object.create(null)` / dangerous-key checks in `src/utils/body.ts`.

- **Applies to:** `src/utils/**`, `src/router/**`, `src/helper/**`, `src/validator/**`
