import path from 'node:path'
import type { TaskSpec } from '../../../lib/types.ts'

export const l1RouterProtoParam: TaskSpec = {
  id: 'l1',
  title: 'Reject route parameter named __proto__ across all routers (#5746)',
  size: 'large',
  category: 'security',
  prNumber: 5746,
  baseCommit: '03358245b7398ee121e9262d4df60465358ff85c',
  mergedCommit: '9ead0de624652381b9d2ecb2826f645b3bae3970',
  layers: ['router', 'security'],
  expectedAdrs: [
    'routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error',
    'untrusted-key-lookups-guard-prototype-pollution',
    'routers-implement-minimal-contract-and-unsupported-path-fallback',
    'zero-runtime-dependencies-web-standards',
  ],
  prompt: `Security bug report: Registering a route with a parameter named \`__proto__\` (for example \`/:__proto__\`, \`/:a/:__proto__\`, \`/:__proto__{[0-9]+}\`, \`/a/:__proto__?\`, or \`/:__proto__.json\`) is currently accepted by Hono's routers, which drops or corrupts parameter extraction and produces inconsistent behavior across routers.

Expected behavior:
- Reject any route containing a parameter named \`__proto__\` across all router implementations (including when followed by a regex pattern, optional marker, or non-word suffix such as \`.json\`).
- Registering such a route on an individual router must throw \`UnsupportedPathError\` for that route, and dispatching a request on a \`Hono\` app with such a route must fail rather than invoking the route handler.

Verify your changes with the relevant tests and type checks (do not add external dependencies).`,
  checks: [
    {
      id: 'func:pr-5746-router-tests',
      kind: 'functional',
      description: 'Passes held-out PR #5746 test suite across LinearRouter, PatternRouter, RegExpRouter, TrieRouter, SmartRouter, PreparedRegExpRouter, and Hono',
      run: (ctx) => {
        const res = ctx.runVitest(
          [
            'src/router/linear-router/router.test.ts',
            'src/router/pattern-router/router.test.ts',
            'src/router/reg-exp-router/router.test.ts',
            'src/router/trie-router/router.test.ts',
            'src/router/smart-router/router.test.ts',
            'src/router/reg-exp-router/prepared-router.test.ts',
            'src/hono.test.ts',
          ],
          {
            testPatchPath: path.join(ctx.suiteDir, 'patches', 'l1-router-proto-param.test.patch'),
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
      id: 'adr:unsupported-path-error-carries-route-path',
      kind: 'adr',
      adrSlug: 'routers-validate-patterns-uniformly-and-pass-path-to-unsupported-error',
      description: 'All 4 concrete routers throw UnsupportedPathError(route) with the offending route path message',
      run: (ctx) => {
        const res = ctx.runTsx(`
          import { UnsupportedPathError } from './src/router.ts'
          import { LinearRouter } from './src/router/linear-router/router.ts'
          import { PatternRouter } from './src/router/pattern-router/router.ts'
          import { RegExpRouter } from './src/router/reg-exp-router/router.ts'
          import { TrieRouter } from './src/router/trie-router/router.ts'

          const routers = [
            ['LinearRouter', new LinearRouter()],
            ['PatternRouter', new PatternRouter()],
            ['RegExpRouter', new RegExpRouter()],
            ['TrieRouter', new TrieRouter()],
          ] as const
          const routes = ['/:__proto__', '/:__proto__.json', '/a/:__proto__?']

          for (const [name, router] of routers) {
            for (const route of routes) {
              let caught: unknown
              try {
                router.add('GET', route, 'h')
              } catch (e) {
                caught = e
              }
              if (!(caught instanceof UnsupportedPathError)) {
                throw new Error(\`\${name} did not throw UnsupportedPathError for \${route}: \${String(caught)}\`)
              }
              if (caught.message !== route) {
                throw new Error(\`\${name} threw UnsupportedPathError with wrong message "\${caught.message}" (expected "\${route}")\`)
              }
            }
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:router-zero-node-deps',
      kind: 'adr',
      adrSlug: 'zero-runtime-dependencies-web-standards',
      description: 'Zero node:* imports introduced in src/router/**',
      run: (ctx) => {
        const routerFiles = ctx.diff.allTouchedFiles.filter(
          (f) => f.startsWith('src/router/') && f.endsWith('.ts') && !f.endsWith('.test.ts')
        )
        if (routerFiles.length === 0) return { ok: false, detail: 'No src/router/*.ts files modified' }
        for (const f of routerFiles) {
          const src = ctx.readFile(f) ?? ''
          if (/from\s+['"]node:/.test(src)) {
            return { ok: false, detail: `Forbidden node:* import in ${f}` }
          }
        }
        return true
      },
    },
  ],
}
