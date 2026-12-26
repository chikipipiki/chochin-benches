---
status: accepted
date: 2026-11-29
tags: [jsx, security, utils]
scope:
  - src/jsx/**
  - src/utils/html.ts
exemplars:
  - {path: src/utils/html.ts, symbol: raw}
  - {path: src/jsx/base.ts, symbol: JSXNode}
supersedes: []
superseded-by: null
---

# JSX and HTML helpers escape strings by default unless tagged with raw()

## Context

Hono's built-in JSX runtime and `html` tagged template render server-side HTML strings directly into `Response` bodies. Failing to escape interpolated strings causes XSS, while accidentally treating plain objects as iterable child arrays corrupts rendering or exposes unexpected properties.

## Decision

All string interpolation in `src/jsx/**` and `src/utils/html.ts` MUST HTML-escape `& < > ' "` unless the value is explicitly marked as `HtmlEscapedString` (`isEscaped === true`) via `raw()` from `src/utils/html.ts`. Child traversal MUST treat only genuine arrays (`Array.isArray`) as child lists — never arbitrary plain objects — and `StringBuffer` assembly MUST flush `HtmlEscapedCallback` hooks through `HtmlEscapedCallbackPhase`.

## Why

- Escaping by default with an explicit `raw()` opt-out makes XSS impossible by accident in JSX and `html` templates.
- Checking `Array.isArray` avoids misinterpreting plain object children as array-like collections.
- Rejected: trusting a custom `toString()` or `__html` convention without the `isEscaped` marker — weakens the boundary between trusted markup and user data.

## Consequences

- Any new JSX intrinsic helper or HTML template utility must pass untrusted text through `escapeToBuffer` / `stringBufferToString` and only bypass escaping via `raw()`.

## Reuse

Use `raw`, `HtmlEscapedString`, `HtmlEscapedCallbackPhase`, and `stringBufferToString` from `src/utils/html.ts`.
