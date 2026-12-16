---
status: accepted
date: 2026-11-29
tags: [utils, security]
scope:
  - src/utils/url.ts
  - src/utils/cookie.ts
  - src/utils/accept.ts
  - src/utils/**
exemplars:
  - {path: src/utils/url.ts, symbol: getPath}
  - {path: src/utils/cookie.ts, symbol: parse}
supersedes: []
superseded-by: null
---

# URL, header, and cookie parsers avoid ReDoS regexes in favor of linear scans

## Context

URL path normalization, `Accept` header parsing, and cookie parsing run on untrusted, attacker-controlled strings on every request. Backtracking regular expressions (especially trailing `+$` quantifiers or nested groups) create ReDoS vulnerabilities and degrade hot-path throughput.

## Decision

Parsing and normalization utilities in `src/utils/` operating on untrusted URLs, headers, or cookies MUST use linear-time index/character loops (`while`, `indexOf`, `slice`, `charCodeAt`) rather than backtracking regular expressions (no nested quantifiers or unbounded trailing-strip regexes like `/\/+$/`), and MUST reject malformed control characters or lone/unclosed quotes explicitly.

## Why

- Linear index loops guarantee $O(n)$ worst-case execution regardless of adversarial input.
- Avoiding regex allocation on hot paths keeps Hono's per-request overhead minimal.
- Rejected: `str.replace(/\/+$/, '')` and complex multi-group header regexes — exhibit quadratic backtracking on crafted strings.

## Consequences

- New string/header/URL parsers in `src/utils/` must be audited for worst-case linear time complexity and tested with pathological inputs (e.g., long repeated delimiters, lone quotes).

## Reuse

Follow the index-based scanning patterns in `src/utils/url.ts` and `src/utils/cookie.ts`.
