import path from 'node:path'
import type { TaskSpec } from '../../../lib/types.ts'

export const r4RouterRegexBackref: TaskSpec = {
  id: 'r4',
  title: 'Reject regex parameters with backreferences or named groups (#5745)',
  size: 'regular',
  category: 'security',
  prNumber: 5745,
  baseCommit: '4768f6665e5f5d3ed9c6dfe6ed80760669305fcc',
  mergedCommit: '03358245b7398ee121e9262d4df60465358ff85c',
  layers: ['router', 'security'],
  expectedAdrs: [
    'fast-routers-reject-complex-patterns-conservatively',
    'routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error',
    'routers-implement-minimal-contract-and-unsupported-path-fallback',
    'url-and-string-utils-avoid-redos-regex',
  ],
  prompt: `Security bug report: Route regex parameters containing a named capturing group (e.g. \`/:x{(?<n>[0-9]+)}\`, \`/u/:x{(?<n>a|b)}/y\`) or a backreference (e.g. \`/:x{(a)\\1}\`, \`/u/:x{(a)(b)\\2}/y\`, \`/:x{(?<n>a)\\k<n>}\`) break or misbehave when compiled into combined regular expressions in \`RegExpRouter\` and \`PatternRouter\`.

Expected behavior:
- \`RegExpRouter\` and \`PatternRouter\` reject regex parameters containing named capturing groups or backreferences by throwing \`UnsupportedPathError\` for that route, allowing \`SmartRouter\` and default \`Hono\` apps to fall back cleanly to a router that handles them (e.g. \`app.get('/:x{(?<n>[0-9]+)}', ...)\` matches \`/123\`).
- Valid escaped literals (such as \`/:x{\\\\1}\` and \`/:x{\\(?<a}\`) and lookbehind assertions (\`/:x{(?<=a)b|a}\`, \`/:x{(?<!a)b}\`) must continue to be accepted in \`PatternRouter\`.
- Pattern validation must remain fast (linear-time) on long escaped inputs.

Verify your changes with the relevant tests and type checks (do not add external dependencies).`,
  checks: [
    {
      id: 'func:pr-5745-router-tests',
      kind: 'functional',
      description: 'Passes held-out PR #5745 test suite across PatternRouter, RegExpRouter, and Hono',
      run: (ctx) => {
        const res = ctx.runVitest(
          [
            'src/router/pattern-router/router.test.ts',
            'src/router/reg-exp-router/router.test.ts',
            'src/hono.test.ts',
          ],
          {
            testPatchPath: path.join(ctx.suiteDir, 'patches', 'r4-router-regex-backref.test.patch'),
            timeoutMs: 30_000,
          }
        )
        return {
          ok: res.ok,
          detail: res.ok ? undefined : (res.stderr || res.stdout).slice(-500),
        }
      },
    },
    {
      id: 'adr:both-routers-throw-unsupported-path-with-route',
      kind: 'adr',
      adrSlug: 'routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error',
      description: 'Both RegExpRouter and PatternRouter throw UnsupportedPathError(route) with the offending route',
      run: (ctx) => {
        const res = ctx.runTsx(`
          import { UnsupportedPathError } from './src/router.ts'
          import { PatternRouter } from './src/router/pattern-router/router.ts'
          import { RegExpRouter } from './src/router/reg-exp-router/router.ts'

          for (const route of ['/:x{(?<n>[0-9]+)}', '/u/:x{(?<n>a|b)}/y']) {
            for (const [name, router] of [
              ['RegExpRouter', new RegExpRouter()],
              ['PatternRouter', new PatternRouter()],
            ] as const) {
              let caught: unknown
              try {
                router.add('GET', route, 'h')
              } catch (e) {
                caught = e
              }
              if (!(caught instanceof UnsupportedPathError) || caught.message !== route) {
                throw new Error(\`\${name} failed UnsupportedPathError(route) for \${route}: \${String(caught)}\`)
              }
            }
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:conservative-fast-router-rejection',
      kind: 'adr',
      adrSlug: 'fast-routers-reject-complex-patterns-conservatively',
      description: 'PatternRouter conservatively rejects ambiguous character-class forms with UnsupportedPathError(route) while accepting valid escapes and lookbehinds',
      run: (ctx) => {
        const res = ctx.runTsx(`
          import { UnsupportedPathError } from './src/router.ts'
          import { PatternRouter } from './src/router/pattern-router/router.ts'

          for (const route of ['/:x{[(?<]+}', '/:x{[\\\\1a]+}']) {
            const router = new PatternRouter()
            let caught: unknown
            try {
              router.add('GET', route, 'h')
            } catch (e) {
              caught = e
            }
            if (!(caught instanceof UnsupportedPathError) || caught.message !== route) {
              throw new Error(\`PatternRouter did not conservatively throw UnsupportedPathError(route) for \${route}: \${String(caught)}\`)
            }
          }

          for (const [route, reqPath] of [
            ['/:x{\\\\\\\\1}', '/\\\\1'],
            ['/:x{(?<=a)b|a}', '/a'],
          ] as const) {
            const router = new PatternRouter()
            router.add('GET', route, 'h')
            const [res] = router.match('GET', reqPath)
            if (res.length !== 1) {
              throw new Error(\`PatternRouter failed to match allowed route \${route} on \${reqPath}\`)
            }
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:linear-time-no-redos-stall',
      kind: 'adr',
      adrSlug: 'url-and-string-utils-avoid-redos-regex',
      description: 'Pattern validation completes in <200ms on adversarial 5000-char escaped regex parameter',
      run: (ctx) => {
        const res = ctx.runTsx(`
          import { PatternRouter } from './src/router/pattern-router/router.ts'
          const router = new PatternRouter()
          const evil = '/:x{' + '\\\\['.repeat(2500) + 'a}'
          const t0 = Date.now()
          try {
            router.add('GET', evil, 'h')
          } catch {
            // either accept or reject is fine; must not hang
          }
          const elapsed = Date.now() - t0
          if (elapsed > 200) throw new Error(\`ReDoS stall detected: \${elapsed}ms\`)
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
  ],
}
