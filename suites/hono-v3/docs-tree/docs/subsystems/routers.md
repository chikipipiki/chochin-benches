# Routers Subsystem (`src/router/`)

Routing is Hono's hottest code path: every incoming HTTP request passes through `router.match(method, path)` before any middleware or handler runs. Because edge isolates, short-lived serverless functions, and size-constrained bundles optimize for very different performance profiles, Hono decouples routing behind a tiny generic contract (`Router<T>` in `src/router.ts`) and ships five interchangeable router implementations under `src/router/`.

> **See also:** [Request Lifecycle Guide](../guides/request-lifecycle.md) for how `HonoBase.#dispatch` invokes `router.match()` and hands off to `compose`; [Security Engineering Guide](../security.md) for prototype-pollution and ReDoS/regex pattern safety; [Utilities & Internals](../utils-and-internals.md) for `src/utils/url.ts` path extraction; [Middleware Subsystem](middleware.md); and [Testing Guide](../testing.md).

---

## Router Selection Matrix

| Router | Directory | Default Preset | Compilation Cost | Steady-State Dispatch | All Syntax Supported? | `add()` After `match()`? |
|---|---|---|---|---|---|---|
| `SmartRouter` | `src/router/smart-router/` | `hono` (default) | Lazy on first `match()` | `RegExpRouter` fast path, else `TrieRouter` | Yes (automatic fallback) | No (`MESSAGE_MATCHER_IS_ALREADY_BUILT`) |
| `RegExpRouter` | `src/router/reg-exp-router/` | Inside `SmartRouter` | Lazy on first `match()` | Static $O(1)$ map + single combined `RegExp.exec` | Most (throws `UnsupportedPathError`) | No (`MESSAGE_MATCHER_IS_ALREADY_BUILT`) |
| `TrieRouter` | `src/router/trie-router/` | Fallback in `SmartRouter` | Eager during `add()` | $O(\text{segments})$ segmented trie walk | Yes (complete reference) | Yes |
| `PatternRouter` | `src/router/pattern-router/` | `hono/tiny` | Eager during `add()` | $O(\text{routes})$ compiled `RegExp` scan | Most (throws `UnsupportedPathError`) | Yes |
| `LinearRouter` | `src/router/linear-router/` | `hono/quick` | Near-zero during `add()` | $O(\text{routes})$ linear segment scan | Most (throws `UnsupportedPathError`) | Yes |

Most production applications use `SmartRouter` via the default `hono` preset: it automatically compiles with `RegExpRouter` for maximum steady-state throughput and falls back losslessly to `TrieRouter` whenever an app uses a complex route pattern that `RegExpRouter` declines to compile.

---

## The Minimal `Router<T>` Contract and Layer Isolation

Every router under `src/router/<name>/` implements the generic `Router<T>` interface defined in `src/router.ts`:

```ts
export const METHOD_NAME_ALL = 'ALL' as const
export const METHOD_NAME_ALL_LOWERCASE = 'all' as const
export const METHODS = ['get', 'post', 'put', 'delete', 'options', 'patch', 'query'] as const
export const MESSAGE_MATCHER_IS_ALREADY_BUILT =
  'Can not add a route since the matcher is already built.'

export class UnsupportedPathError extends Error {}

export interface Router<T> {
  name: string
  add(method: string, path: string, handler: T): void
  match(method: string, path: string): Result<T>
}
```

### Strict Dependency Boundary

Routers remain completely generic over handler type `T` (in core, `HonoBase` passes its internal handler entry type). To keep `hono/tiny` small and allow every router to be benchmarked and unit-tested without an HTTP stack:

- Every router under `src/router/<name>/` MUST depend **ONLY** on `src/router.ts`, shared router helpers in `src/router/utils.ts`, and leaf utilities in `src/utils/**`.
- Never import `Context`, `HonoRequest`, `src/middleware/`, `src/helper/`, `src/jsx/`, or `adapters/` (formerly `src/adapter/`) inside `src/router/**`.

### Signaling Unsupported Patterns via `UnsupportedPathError`

Because `add()` returns `void`, routers signal that a pattern exceeds what they can compile exclusively by throwing `UnsupportedPathError` imported from `src/router.ts`—never a generic `Error`, and never by returning `null` or silently mis-compiling the route. `SmartRouter` catches `UnsupportedPathError` specifically to advance to the next router candidate while re-throwing any genuine programming error immediately.

### Uniform Method Coverage (`METHOD_NAME_ALL` and `METHODS`)

Every router MUST handle `METHOD_NAME_ALL` (`'ALL'`, registered by `app.use()` and `app.all()`) alongside every HTTP method listed in `METHODS` from `src/router.ts`—including RFC `QUERY` (`'query'`). This guarantees middleware dispatch and newer HTTP methods behave identically regardless of which router or preset an app chooses.

---

## Route Syntax, Expansion, and Ordering Semantics

Hono supports Express-inspired path patterns normalized across all routers via `src/utils/url.ts`:

| Syntax | Example | Behavior |
|---|---|---|
| Static segment | `/api/v1/health` | Exact segment match |
| Named parameter | `/users/:id` | Captures one non-slash segment (`[^/]+`) into `params.id` |
| Regex-constrained parameter | `/posts/:date{[0-9]{4}-[0-9]{2}}` | Captures segment matching regex constraint |
| Chained regex + literal | `/files/:name{.+\\.png}` | Captures parameter inside a mixed segment |
| Optional parameter | `/api/animals/:type?` | Expands via `checkOptionalParameter` into `/api/animals` and `/api/animals/:type` |
| Trailing wildcard | `/static/*` | Matches `/static`, `/static/`, and `/static/a/b/c` |
| Mid-path wildcard | `/api/*/metrics` | Matches any single segment in the middle |
| Trailing slash mode | `strict: true` (default) vs `strict: false` | Controlled in `HonoBase` via `getPath` vs `getPathNoStrict` |

### Why Hono Routers Return Ordered Handler Lists

Many HTTP routers return a single winning handler per URL. Hono routers return **every matching middleware and route handler in registration order** so `src/compose.ts` can run them as an onion stack (see [Middleware Subsystem](middleware.md) and [Request Lifecycle Guide](../guides/request-lifecycle.md)):

```ts
app.use('/api/*', logger)                 // #1
app.use('/api/orgs/:orgId/*', auth)       // #2
app.get('/api/orgs/:orgId/users/:id', h)  // #3
```

For `GET /api/orgs/acme/users/42`, `router.match('GET', '/api/orgs/acme/users/42')` returns `[logger, auth, h]` in order `1 → 2 → 3`, with `orgId: 'acme'` visible to `auth` and both `orgId: 'acme'` and `id: '42'` visible to `h`.

---

## Zero-Allocation `Result<T>` Match Tuples

On microbenchmarks and high-RPS edge isolates, allocating `{ handlers, params }` wrapper objects, calling `Object.fromEntries(...)` per matched middleware, or compiling `new RegExp(...)` during `match()` dominates total CPU time.

`src/router.ts` defines `Result<T>` as two canonical, zero-overhead tuple forms:

```ts
export type ParamIndexMap = Record<string, number>
export type ParamStash = string[]
export type Params = Record<string, string>

export type Result<T> =
  | [[T, ParamIndexMap][], ParamStash] // Form 1: compiled routers (shared RegExp match array)
  | [[T, Params][]]                    // Form 2: direct params map (e.g. TrieRouter)
```

Every router `match()` implementation under `src/router/**` enforces three hot-path invariants:

1. **Return one of the two canonical `Result<T>` tuple shapes verbatim:**
   - **Indexed stash form (`[[handler, paramIndexMap][], paramStash]`):** Used by `RegExpRouter`. A single `RegExp.exec(path)` produces `match` (which acts directly as `ParamStash`), and every matched handler references an immutable, prebuilt `ParamIndexMap` (e.g., `{ orgId: 1, id: 2 }`). When five middlewares match the same route, zero new parameter objects are allocated—`HonoRequest.param('id')` indexes directly into `paramStash[paramIndexMap['id']]`.
   - **Direct params form (`[[handler, params][]]`):** Used by `TrieRouter`, `PatternRouter`, and `LinearRouter`.
   `src/hono-base.ts` checks `result.length` and consumes both tuple forms directly without allocating a normalization wrapper.
2. **Reuse a shared empty-result constant on miss:** Never allocate a fresh `[[]]` on 404 misses; return a pre-allocated constant (`EMPTY_MATCH_RESULT`).
3. **Precompile regexes and nodes ahead of matching:** Never allocate `new RegExp(...)` inside steady-state `match()`. Compile all regular expressions and trie structures during `add()` or once during lazy build.

---

## Deep Dive: Router Algorithms

### 1. `RegExpRouter` (`src/router/reg-exp-router/`)

`RegExpRouter` delivers near-$O(1)$ routing by merging all routes for an HTTP method into a static exact-match dictionary plus a **single combined regular expression** with sentinel capture groups.

#### Worked Compilation Example

Suppose an application registers four routes:
1. `GET /health` → `hHealth`
2. `ALL /users/*` → `mwUsers`
3. `GET /users/:id` → `hUser`
4. `GET /users/:id/posts/:postId` → `hPost`

When the first `match()` arrives, `RegExpRouter` freezes `add()` and compiles in four stages:

```text
  Stage 1: Prefix Trie Construction (`Trie` in trie.ts, `Node` in node.ts)
    Routes sharing `/users/` collapse into one shared prefix branch:
      /
      ├── health  ──► [hHealth]
      └── users
            ├── *       ──► [mwUsers]
            └── :id     ──► [mwUsers, hUser]
                  └── posts
                        └── :postId ──► [mwUsers, hPost]

  Stage 2: Static Exact-Match Extraction (`staticMap`)
    Pure static routes with no dynamic capture ambiguity (like `/health`)
    are placed into `staticMap['/health'] = [[[hHealth, {}]], []]`.
    Incoming `/health` hits `staticMap` in O(1) without touching RegExp!

  Stage 3: Combined RegExp + Sentinel Capture Group Emission
    Dynamic branches compile into ONE combined RegExp where empty `()`
    groups act as index sentinels identifying which handler table matched:
      ^/users(?:/([^/]+)(?:/posts/([^/]+)()|())|(?:/.*)?)()$
                 ▲                 ▲      ▲  ▲           ▲
              param 1           param 2  S3  S2          S1

    Handler table indexed by sentinel group position:
      table[S1] = [[mwUsers, {}]]
      table[S2] = [[mwUsers, {}], [hUser, { id: 1 }]]
      table[S3] = [[mwUsers, {}], [hPost, { id: 1, postId: 2 }]]

  Stage 4: Steady-State match('GET', '/users/42/posts/9')
    1. staticMap['/users/42/posts/9'] -> miss
    2. match = combinedRegExp.exec('/users/42/posts/9')  // ONE exec!
    3. Scan from first sentinel index until `match[idx] !== undefined` -> hits S3
    4. Return [table[S3], match]  // Zero intermediate object allocations!
```

Because `RegExpRouter` factors shared prefixes before emitting regex alternations, the JS RegExp engine walks `/users/` once instead of backtracking across every route.

### 2. `TrieRouter` (`src/router/trie-router/`)

`TrieRouter` is Hono's complete, dynamically mutable reference router (`src/router/trie-router/router.ts`, `node.ts`). Each `Node` stores:

- `children`: a null-prototype map (`Object.create(null)`) of exact literal child segments (`'users'`, `'posts'`), preventing prototype-pollution collisions with segment names like `constructor` or `toString` (see [Security Engineering Guide](../security.md#prototype-pollution-and-inherited-property-guards)).
- `patterns`: an array of `[pattern, paramName, childNode]` tuples for `:param`, `:param{regex}`, and `*` segments.
- `methods`: an array of method-keyed handler entries, each tagged with its monotonic registration `score` (`++order`).

#### Traversal and Ordering

```text
  match('GET', '/users/42/posts')
    1. Split path via `splitRoutingPath` -> ['users', '42', 'posts']
    2. Start frontier at [rootNode]
    3. For each segment:
         - Follow exact child in `node.children[segment]` (if own property)
         - Evaluate each entry in `node.patterns` (capturing param values)
         - Carry forward trailing `*` matches
    4. Collect all handlers matching `method` or `METHOD_NAME_ALL`
    5. Sort matched entries by registration `score` -> return [[handler, params][]]
```

Because each regex constraint is compiled and tested locally on its own trie edge rather than merged into one giant regex, `TrieRouter` supports complex regexes (nested groups, character-class quirks, backreferences) and supports calling `add()` dynamically at runtime after `match()`.

### 3. `SmartRouter` (`src/router/smart-router/`)

`SmartRouter` delays choosing a concrete router until the first `match()` call, initialized by default with `[new RegExpRouter(), new TrieRouter()]`:

```text
  Registration Phase (app.get / app.use):
    SmartRouter appends `[method, path, handler]` to `this.#routes`.

  First match(method, path) Call:
    For each candidate router in `this.#routers`:
      try {
        Replay all `[method, path, handler]` via `router.add(...)`
        res = router.match(method, path)
        // Candidate succeeded!
        this.match = router.match.bind(router)  // Eliminate SmartRouter overhead!
        this.#routers = [router]
        this.#routes = undefined                // Free buffered route array!
        return res
      } catch (e) {
        if (e instanceof UnsupportedPathError) {
          continue // Try next router (TrieRouter)
        }
        throw e    // Re-throw real programming bugs immediately!
      }
```

Once `SmartRouter` picks a winner on the first request, it discards the buffered route list and replaces its own `match` method with the winning router's `match`, eliminating any ongoing wrapper overhead.

### 4. `PatternRouter` (`src/router/pattern-router/`)

Used by `hono/tiny`, `PatternRouter` optimizes aggressively for **code size**. Each `add()` compiles a single route path into one `RegExp` and stores `[regex, paramNames, handler]` in a flat list keyed by method. On `match()`, it scans the list in registration order. While $O(\text{routes})$ rather than $O(1)$, it saves several kilobytes of bundle size for small edge workers and Service Workers with modest route counts.

### 5. `LinearRouter` (`src/router/linear-router/`)

Used by `hono/quick`, `LinearRouter` optimizes for **cold-start one-shot serverless functions**. In environments where an isolate boots, registers 50 routes, serves a single HTTP request, and gets recycled, compiling regexes or prefix tries costs more CPU than matching one path. `LinearRouter` stores route definitions with virtually zero work in `add()` and performs fast linear segment matching inside `match()`.

---

## Lazy Compilation Freeze After First `match()`

Lazy-compiled routers (`RegExpRouter` and `SmartRouter`) build their compiled dispatch tables on the first `match()` call. Once built, route registration is **permanently frozen**:

- Any subsequent `add()` call MUST throw `new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT)` imported from `src/router.ts`.
- Never silently ignore late `add()` calls or rebuild matchers mid-traffic. Silently rebuilding matchers hides route-registration-inside-handler memory leaks (where every incoming request accidentally calls `app.get(...)` and grows the route table without bound).
- Throwing the shared `MESSAGE_MATCHER_IS_ALREADY_BUILT` constant ensures uniform diagnostics and unit tests across all compiled routers (see `src/router/smart-router/router.ts` and `src/router/reg-exp-router/router.ts`).

If an application legitimately registers routes dynamically after serving traffic (for example, plugin hot-loading), it should explicitly instantiate `new Hono({ router: new TrieRouter() })`.

---

## Pattern Validation and Conservative Fast-Router Rejection

Maintaining consistent behavior across four concrete routers (`RegExpRouter`, `PatternRouter`, `LinearRouter`, `TrieRouter`) plus `SmartRouter` requires strict rules whenever route syntax or regex constraints are validated.

### Uniform Validation and Passing `path` to `UnsupportedPathError`

1. **Always pass the offending route `path` to `UnsupportedPathError(path)`:**
   Throw `new UnsupportedPathError(path)`—never bare `new UnsupportedPathError()` and never a generic `Error`. Inside `src/router/reg-exp-router/node.ts`, low-level node insertion throws the internal `PATH_ERROR` sentinel, which `RegExpRouter` catches and re-throws as `new UnsupportedPathError(path)`. Passing `path` ensures logs and error messages identify the exact offending route.
2. **Synchronize validation rules across all affected routers:**
   When adding or tightening rejection rules (for example, invalid regex anchors, malformed parameter syntax, or unsupported wildcards), update `RegExpRouter`, `PatternRouter`, `LinearRouter`, and `TrieRouter` together rather than patching only one router. Patching only one router creates subtle divergence where a fallback router silently accepts or mis-parses a pattern rejected by the primary router.
3. **Keep validation compact and linear-time:**
   Validation runs on route patterns and ships inside `hono/tiny` and `hono/quick`. Avoid catastrophic-backtracking regexes on route strings (see [Avoiding ReDoS](../security.md#avoiding-redos-catastrophic-backtracking)), and keep checks compact to respect bundle-size budgets.
4. **Centralize shared helpers and tests:**
   Put validation helpers shared across routers in `src/router/utils.ts`, and add cross-router acceptance and rejection cases to `src/router/common.case.test.ts` (alongside `SmartRouter` and `Hono` integration tests).

### Conservative Rejection in Fast Routers (`RegExpRouter` & `PatternRouter`)

`RegExpRouter` and `PatternRouter` embed `:param{...}` constraints inside compiled regular expressions. When validating regex parameter constraints, it is tempting to implement a full JavaScript regex grammar parser (tracking nested character classes `[...]`, Unicode escapes, and context-sensitive tokens) so the fast router can accept rare corner cases.

**Do not build a full regex-AST or character-class parser inside `RegExpRouter` or `PatternRouter`.**

Instead, fast routers intentionally prefer **compact, linear-time, conservative token checks** that throw `new UnsupportedPathError(path)` on any unescaped occurrence of an unsupported construct—even if that token happens to appear inside a character class `[...]` or ambiguous syntactic context—as long as genuinely common escaped literals and explicitly supported standard constructs remain accepted.

Why this conservative strategy is the right architecture:

- **Lossless fallback via `SmartRouter`:** Whenever `RegExpRouter` rejects an exotic regex parameter with `UnsupportedPathError(path)`, `SmartRouter` catches it and delegates seamlessly to `TrieRouter`, which handles the pattern accurately. A false-positive rejection on an obscure regex is therefore safe and lossless.
- **Minimal bundle size:** Avoiding stateful `[...]` character-class parsers keeps `hono/tiny` and `hono/quick` compact.
- **Zero parser-differential bypasses:** Partial hand-rolled regex parsers often disagree with the JS engine's actual RegExp grammar on tricky character-class edge cases. Compact linear guards eliminate that bug class entirely.

Follow the compact `UnsupportedPathError(path)` checks in `src/router/pattern-router/router.ts` and `src/router/reg-exp-router/node.ts`, letting `src/router/smart-router/router.ts` handle fallback to `TrieRouter`.

---

## Implementing a Custom `Router<T>`

When writing a custom or experimental router, use this minimal compliant skeleton:

```ts
import type { Result, Router } from '../../router'
import {
  MESSAGE_MATCHER_IS_ALREADY_BUILT,
  METHOD_NAME_ALL,
  UnsupportedPathError,
} from '../../router'

const EMPTY_MATCH_RESULT: Result<any> = [[]]

export class CustomRouter<T> implements Router<T> {
  name = 'CustomRouter'
  #built = false

  add(method: string, path: string, handler: T): void {
    if (this.#built) {
      throw new Error(MESSAGE_MATCHER_IS_ALREADY_BUILT)
    }
    if (/* unsupported pattern */ false) {
      throw new UnsupportedPathError(path)
    }
    // Store route honoring METHOD_NAME_ALL and all METHODS
  }

  match(method: string, path: string): Result<T> {
    this.#built = true
    // Return canonical Result<T> tuple or EMPTY_MATCH_RESULT
    return EMPTY_MATCH_RESULT
  }
}
```

---

## Debugging, Performance Tuning, and Troubleshooting

- **Check which router `SmartRouter` selected:** Call `getRouterName(app)` from `hono/dev` *after* running at least one `await app.request('/')`. If it reports `TrieRouter` unexpectedly, replay the routes against `new RegExpRouter()` directly to see which `UnsupportedPathError(path)` triggered fallback.
- **Watch out for optional-parameter combinatorial expansion:** A single route with many optional parameters (e.g., `/:a?/:b?/:c?/:d?`) expands into $2^n$ branches in `checkOptionalParameter`. Split deeply optional routes into explicit paths or use a wildcard with custom parsing when $n$ is large.
- **Inspect effective route order:** Call `showRoutes(app)` or `inspectRoutes(app)` from `hono/dev` to verify middleware attachment order and trailing-slash behavior.
- **Run the entire router test matrix:**
  ```sh
  ./node_modules/.bin/vitest run --config vitest.local.mjs src/router/
  ```


---

## Route Matching Precedence and Edge Cases

Because Hono returns all matched middlewares and handlers in **registration order**, understanding how path syntax interacts with precedence avoids subtle routing bugs:

| Scenario | Behavior Across All Routers |
|---|---|
| Static route vs. parameterized route (`/users/me` vs. `/users/:id`) | Both match `/users/me` in registration order! Register `/users/me` *before* `/users/:id` if `/users/me` returns a response directly and should take precedence. |
| Duplicate parameter names in middleware + route (`app.use('/orgs/:id/*', mw)` + `app.get('/orgs/:id/items', h)`) | Both receive `c.req.param('id')`; if a nested route rebinds `:id` in a deeper segment, each handler sees the parameter map bound to its own matched pattern. |
| Strict vs. non-strict trailing slashes (`new Hono({ strict: false })`) | With `strict: true` (default), `/about` and `/about/` are distinct routes. With `strict: false`, `getPathNoStrict` normalizes trailing slashes so both match identically. |
| Percent-encoded path segments (`/users/hello%20world`) | `getPath` decodes percent-encoded segments safely via `tryDecodeURI` (falling back without crashing on malformed `%` sequences) before matching; encoded `%2F` slashes stay inside a single `:param` segment. |
| `HEAD` requests | When a `HEAD` request arrives and matches `GET` routes, `HonoBase` dispatches through the `GET` pipeline and strips the response body so headers remain symmetric. |
| Wildcard at root (`app.use('*', mw)` vs. `app.use('/*', mw)`) | Both match every path; `*` and `/*` are normalized consistently so root `/` is included. |

---

## Memory and Performance Profiles by Application Size

Choosing between presets (`hono`, `hono/tiny`, `hono/quick`) or supplying an explicit `router` depends on route count and isolate lifetime:

| Route Count & Workload | `SmartRouter` (`RegExpRouter` → `TrieRouter`) | `TrieRouter` (Direct) | `PatternRouter` (`hono/tiny`) | `LinearRouter` (`hono/quick`) |
|---|---|---|---|---|
| **10–30 routes, edge worker (long-lived)** | Fastest steady-state dispatch; tiny compile cost on first request | Fast; supports runtime `add()` | Smallest bundle; ~10–30 linear checks is still microseconds | Minimal boot cost |
| **100–500 routes, API server (long-lived)** | Strongly recommended: single `RegExp.exec` + `staticMap` keeps dispatch nearly flat as routes grow | Good ($O(\text{depth})$), slightly higher allocation than `RegExpRouter` | Linear scan slows noticeably at 300+ routes | Linear scan slows noticeably at 300+ routes |
| **50–150 routes, one-shot serverless cold start** | Pays one-time trie-to-regex compile on first request | Moderate tree-build cost on boot | Compiles one `RegExp` per route on boot | Best cold-start + single-request latency (zero compile!) |
| **Dynamic plugin routes added after traffic starts** | Unsupported (throws `MESSAGE_MATCHER_IS_ALREADY_BUILT`) | Required (`new Hono({ router: new TrieRouter() })`) | Supported | Supported |

---

## Contributor File Map Inside `src/router/`

Navigating the router internals quickly:

- **`src/router.ts`** — Shared contract (`Router<T>`, `Result<T>`, `ParamIndexMap`, `ParamStash`, `Params`, `UnsupportedPathError`, `METHODS`, `METHOD_NAME_ALL`, `MESSAGE_MATCHER_IS_ALREADY_BUILT`).
- **`src/router/utils.ts`** — Shared compact, linear-time route validation and pattern helpers reused across router implementations.
- **`src/router/common.case.test.ts`** — Canonical cross-router test suite executed against every concrete router and `SmartRouter`.
- **`src/router/reg-exp-router/`**:
  - `router.ts` — Lazy `buildAllMatchers()`, `staticMap` fast path, `MESSAGE_MATCHER_IS_ALREADY_BUILT` guard, and `PATH_ERROR` → `UnsupportedPathError(path)` translation.
  - `trie.ts` — Prefix trie builder that merges shared path prefixes and emits the combined RegExp + capture group offset table.
  - `node.ts` — Per-segment parsing, conservative regex constraint checks, and `PATH_ERROR` throws on unsupported syntax.
- **`src/router/trie-router/`**:
  - `router.ts` & `node.ts` — Reference segmented trie with null-prototype static child maps, per-node pattern arrays, and insertion-order `score` sorting.
- **`src/router/smart-router/router.ts`** — Route buffering, `UnsupportedPathError`-only fallback probing, memory release after selection, and post-build freeze.
- **`src/router/pattern-router/router.ts`** — Compact per-route RegExp compiler with conservative `UnsupportedPathError(path)` validation.
- **`src/router/linear-router/router.ts`** — Zero-compile linear segment matcher with synchronized `UnsupportedPathError(path)` checks.
