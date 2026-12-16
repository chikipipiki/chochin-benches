# Helpers (Cookie, Proxy, Streaming, Adapter Env)

Covers: `src/helper/**`

Runtime detection/env access, signed cookie MAC binding, cookie prefix enforcement, proxy hop-by-hop stripping, and streaming frame cleanup.

---

### Proxy and cookie helpers enforce RFC hop-by-hop stripping and cookie prefix security

### Context

Forwarding incoming request headers verbatim to an upstream origin breaks HTTP/1.1 framing and leaks hop-by-hop or wrong `Host` headers. Similarly, setting cookies with `__Secure-` or `__Host-` prefixes without enforcing RFC 6265bis attributes silently creates invalid or insecure cookies.

### Decision

Proxy helpers under `src/helper/proxy/**` MUST strip hop-by-hop headers (`connection`, `keep-alive`, `proxy-authenticate`, `proxy-authorization`, `te`, `trailer`, `transfer-encoding`, `upgrade`) and MUST NOT forward the incoming `host` header verbatim to a different upstream target. Cookie helpers under `src/helper/cookie/**` MUST enforce `__Secure-` (`secure: true`) and `__Host-` (`secure: true`, `path: '/'`, no `domain`) prefix constraints and validate names/values against control characters and lone quotes.

### Why

- Stripping hop-by-hop headers prevents request smuggling and upstream TLS/SNI mismatches.
- Enforcing cookie prefixes at helper call time catches misconfiguration immediately instead of letting browsers silently drop security cookies.
- Rejected: trusting callers to remember `secure: true` on `__Host-` cookies — easy to misconfigure in dev/prod parity gaps.

### Consequences

- Proxy and cookie helper changes must keep explicit negative tests for hop-by-hop headers and invalid prefix combinations.

### Reuse

Reuse the header filtering in `src/helper/proxy/index.ts` and the prefix validation in `src/helper/cookie/index.ts` and `src/utils/cookie.ts`.

- **Applies to:** `src/helper/proxy/**`, `src/helper/cookie/**`

---

### Runtime detection and env access stay centralized in helper/adapter without DOM-only types

### Context

Helpers and middlewares occasionally need runtime-specific behavior or environment bindings (`workerd`, `node`, `deno`, `bun`, `fastly`, `edge-light`). Scattering ad-hoc `typeof Deno !== 'undefined'` or `process.versions` checks across helpers leads to inconsistent detection, and leaking DOM-only types (`WebSocketEventMap`, `Window`) breaks Deno and Workers typechecks.

### Decision

Code outside `src/adapter/**` MUST detect runtimes and read environment variables exclusively through `getRuntimeKey()` and `env(c)` from `src/helper/adapter/index.ts` (never sniffing globals or `process.env` directly). Public helper types under `src/helper/**` (especially `src/helper/websocket/**`) MUST remain free of DOM-only global type dependencies so `tsconfig` without `"dom"` compiles cleanly.

### Why

- Centralizing runtime detection in `src/helper/adapter/index.ts` keeps User-Agent (`navigator.userAgent`) and fallback checks consistent as runtimes evolve.
- Avoiding DOM-only types lets Node, Deno, and Workers projects typecheck without pulling `lib.dom.d.ts`.
- Rejected: reading `globalThis.process.env` inside individual helpers — fails silently on Cloudflare Workers where bindings live on `c.env`.

### Consequences

- Any new runtime target is added in one place (`Runtime` union and `getRuntimeKey` in `src/helper/adapter/index.ts`).

### Reuse

Import `env` and `getRuntimeKey` from `../adapter` (inside `src/helper/**`) or `../../helper/adapter` (inside `src/middleware/**`).

- **Applies to:** `src/helper/adapter/**`, `src/helper/**`

---

### Signed cookies bind cookie name and value with a 0xFF domain separator in HMAC input

### Context

Signing only a cookie's value allows an attacker who holds a valid signed cookie `a=value.sig` to replay that exact `value.sig` under another cookie name `b=value.sig` signed with the same secret. Using plain UTF-8 concatenation (`name=value`) also risks collisions with legacy v4 signatures over plain string values.

### Decision

Signed cookie generation and verification in `src/utils/cookie.ts` (and callers under `src/helper/cookie/**`) MUST compute the HMAC-SHA256 input over `[0xff, ...UTF8(name + '=' + value)]` via `signedData(name, value)`, binding both the cookie name and value while prefixing a `0xFF` byte that cannot occur in valid UTF-8.

### Why

- Binding `name` into the MAC prevents cross-cookie value/signature swapping between cookies sharing a secret.
- Because a cookie name cannot contain `=`, `name + '=' + value` is unambiguous.
- Prefixing `0xFF` (invalid in UTF-8 per RFC 3629) guarantees domain separation from any legacy v4 plain-string signature.
- Rejected: signing `value` alone or plain UTF-8 `${name}=${value}` — vulnerable to cross-cookie replay or v4 plain-string collisions.

### Consequences

- Any cookie signing helper or verification path must pass both cookie `name` and `value` into `signedData` / `makeSignature` / `verifySignature`.

### Reuse

Follow `signedData`, `makeSignature`, `verifySignature`, `serializeSigned`, and `parseSigned` in `src/utils/cookie.ts`.

- **Applies to:** `src/utils/cookie.ts`, `src/helper/cookie/**`

---

### Streaming helpers sanitize frame metadata, close in finally, and stash Context in WeakMap

### Context

Streaming helpers (`stream`, `streamText`, `streamSSE`, and future line/event streams) write framed data over long-lived `TransformStream` responses. Unsanitized CR/LF in metadata injects forged frames, missing `finally` cleanup leaks open HTTP connections, and strong references to `Context` leak memory on runtimes like Bun.

### Decision

Streaming helpers under `src/helper/streaming/**` MUST extend or wrap `StreamingApi` from `src/utils/stream.ts`, reject CR/LF (`[\r\n]`) in single-line frame metadata fields (throwing `Error` before writing), support both synchronous and asynchronous `onError` callbacks (`(e: Error, stream) => void | Promise<void>`), ALWAYS call `stream.close()` in a `finally` block, and hold any required `Context` reference in a `WeakMap<ReadableStream, Context>` rather than a strong `Map`.

### Why

- Rejecting `[\r\n]` in `event`, `id`, `retry`, or frame headers stops SSE/line-protocol frame smuggling.
- `finally { stream.close() }` guarantees clients receive EOF even when callbacks or `onError` throw.
- `WeakMap` prevents Bun from destroying `Context` mid-stream without retaining closed streams forever.
- Rejected: requiring `onError` to return a `Promise` or ignoring sync throws — breaks simple error loggers.

### Consequences

- Every streaming helper must test CR/LF rejection, sync + async `onError`, and guaranteed stream closure on thrown errors.

### Reuse

Extend `StreamingApi` from `src/utils/stream.ts` and mirror `SSEStreamingApi`, `run()`, and `contextStash` in `src/helper/streaming/sse.ts`.

- **Applies to:** `src/helper/streaming/**`, `src/utils/stream.ts`
