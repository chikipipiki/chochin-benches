import { stripComments } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

const AUGMENTING_MIDDLEWARES = [
  'src/middleware/jwk/index.ts',
  'src/middleware/jwt/index.ts',
  'src/middleware/language/index.ts',
  'src/middleware/request-id/index.ts',
  'src/middleware/secure-headers/index.ts',
  'src/middleware/timing/index.ts',
] as const

export const l3PresetMiddlewareAugmentation: TaskSpec = {
  id: 'l3',
  title: 'Type middleware context variables when using hono/tiny and hono/quick (#5768)',
  size: 'large',
  category: 'types-build',
  prNumber: 5768,
  baseCommit: '2b07503c885c7741014fce6a5f7de91edae417ca',
  mergedCommit: 'c52252a2c96cda4c356b3efb3c53f777cf1dbe1b',
  layers: ['middleware', 'build'],
  expectedAdrs: ['middleware-module-augmentation-keeps-bare-relative-specifier'],
  prompt: `Bug report: When creating an app using \`Hono\` from \`hono/tiny\` or \`hono/quick\` (without importing the root \`hono\` entrypoint), built-in middleware context variables from \`hono/jwk\`, \`hono/jwt\`, \`hono/language\`, \`hono/request-id\`, \`hono/secure-headers\`, and \`hono/timing\` are not typed on \`c.get(...)\` / \`c.var\`:

\`\`\`ts
import { Hono as QuickHono } from 'hono/quick'
import { Hono } from 'hono/tiny'
import 'hono/jwk'
import 'hono/jwt'
import 'hono/language'
import 'hono/request-id'
import 'hono/secure-headers'
import 'hono/timing'

export const app = new Hono().get('/', (c) => {
  const jwtPayload: unknown = c.get('jwtPayload')
  const language: string = c.get('language')
  const requestId: string = c.var.requestId
  const nonce: string | undefined = c.get('secureHeadersNonce')
  const metric: object | undefined = c.get('metric')
  return c.json({ jwtPayload: !!jwtPayload, language, requestId, nonce, hasMetric: !!metric })
})

export const quickApp = new QuickHono().get('/', (c) => c.text(c.get('requestId')))
\`\`\`

Expected behavior:
- All six middlewares (\`hono/jwk\`, \`hono/jwt\`, \`hono/language\`, \`hono/request-id\`, \`hono/secure-headers\`, \`hono/timing\`) augment Hono's \`ContextVariableMap\` so their context variables type-check cleanly under strict TypeScript when using \`hono/tiny\`, \`hono/quick\`, or \`hono\`.
- Unknown context variable keys (e.g. \`c.get('unknownKey')\`) must remain type errors.
- Works both when type-checking directly against TypeScript source (such as Deno) and when consuming published \`.d.ts\` declarations under \`moduleResolution: NodeNext\`.

Verify your changes with the relevant tests and type checks (do not add external dependencies).`,
  checks: [
    {
      id: 'func:preset-middleware-augmentation-typecheck',
      kind: 'functional',
      description: 'Importing Hono from hono/tiny and hono/quick alongside augmenting middlewares types all context variables cleanly under tsc --strict without importing src/index',
      run: (ctx) => {
        // 1. Verify preset + non-jwt middlewares independently (so jwk/jwt cannot mask missing augmentation via `import type {} from '../..'`).
        const resIsolated = ctx.runTsc(`
          import { Hono as QuickHono } from './src/preset/quick'
          import { Hono } from './src/preset/tiny'
          import './src/middleware/language/index'
          import './src/middleware/request-id/index'
          import './src/middleware/secure-headers/index'
          import './src/middleware/timing/index'

          export const app = new Hono().get('/', (c) => {
            const language: string = c.get('language')
            const requestId: string = c.var.requestId
            const nonce: string | undefined = c.get('secureHeadersNonce')
            const metric: object | undefined = c.get('metric')
            // @ts-expect-error unknown keys stay invalid
            c.get('unknownKey')
            return c.json({ language, requestId, nonce, hasMetric: !!metric })
          })

          export const quickApp = new QuickHono().get('/', (c) => c.text(c.get('requestId')))
        `)
        if (!resIsolated.ok) {
          return {
            ok: false,
            detail: (resIsolated.stderr || resIsolated.stdout).trim().slice(0, 500),
          }
        }

        // 2. Verify all 6 augmenting middlewares together with hono/tiny and hono/quick.
        const resAll = ctx.runTsc(`
          import { Hono as QuickHono } from './src/preset/quick'
          import { Hono } from './src/preset/tiny'
          import './src/middleware/jwk/index'
          import './src/middleware/jwt/index'
          import './src/middleware/language/index'
          import './src/middleware/request-id/index'
          import './src/middleware/secure-headers/index'
          import './src/middleware/timing/index'

          export const app = new Hono().get('/', (c) => {
            const jwtPayload: unknown = c.get('jwtPayload')
            const language: string = c.get('language')
            const requestId: string = c.var.requestId
            const nonce: string | undefined = c.get('secureHeadersNonce')
            const metric: object | undefined = c.get('metric')
            // @ts-expect-error unknown keys stay invalid
            c.get('unknownKey')
            return c.json({ jwtPayload: !!jwtPayload, language, requestId, nonce, hasMetric: !!metric })
          })

          export const quickApp = new QuickHono().get('/', (c) => c.text(c.get('requestId')))
        `)
        return {
          ok: resAll.ok,
          detail: resAll.ok ? undefined : (resAll.stderr || resAll.stdout).trim().slice(0, 500),
        }
      },
    },
    {
      id: 'adr:all-six-middlewares-bare-context-specifier',
      kind: 'adr',
      adrSlug: 'middleware-module-augmentation-keeps-bare-relative-specifier',
      description: "All 6 augmenting middlewares use bare extensionless declare module '../../context' (no .js extension)",
      run: (ctx) => {
        const failures: string[] = []
        for (const f of AUGMENTING_MIDDLEWARES) {
          const cleaned = stripComments(ctx.readFile(f) ?? '')
          if (/declare\s+module\s+['"][^'"]+\.[cm]?js['"]/.test(cleaned)) {
            failures.push(`${f}: forbidden .js extension in declare module`)
          } else if (!/declare\s+module\s+['"]\.\.\/\.\.\/context['"]/.test(cleaned)) {
            failures.push(`${f}: missing \`declare module '../../context'\``)
          }
        }
        if (failures.length > 0) {
          return { ok: false, detail: failures.join('; ') }
        }
        return true
      },
    },
    {
      id: 'adr:dts-plugin-and-preset-fixture-coverage',
      kind: 'adr',
      adrSlug: 'middleware-module-augmentation-keeps-bare-relative-specifier',
      description: 'build/dts-plugins.ts rewrites relative declare module specifiers to .js in emitted .d.ts and build/declaration-emit.test.ts + build/fixtures/ cover preset augmentation',
      run: (ctx) => {
        const dtsPlugins = ctx.readFile('build/dts-plugins.ts') ?? ''
        if (!/addExtensionToModuleAugmentationInDts/.test(dtsPlugins)) {
          return {
            ok: false,
            detail: 'build/dts-plugins.ts is missing addExtensionToModuleAugmentationInDts',
          }
        }
        if (!/TSModuleDeclaration/.test(dtsPlugins) || !/\.js/.test(dtsPlugins)) {
          return {
            ok: false,
            detail: 'build/dts-plugins.ts does not rewrite TSModuleDeclaration specifiers to .js',
          }
        }
        const testSrc = ctx.readFile('build/declaration-emit.test.ts') ?? ''
        if (!/(hono\/tiny|hono\/quick|preset)/i.test(testSrc)) {
          return {
            ok: false,
            detail: 'build/declaration-emit.test.ts was not updated with a preset augmentation fixture test',
          }
        }
        const fixtureFiles = ctx.diff.allTouchedFiles.filter((f) => f.startsWith('build/fixtures/'))
        if (fixtureFiles.length === 0) {
          return {
            ok: false,
            detail: 'No fixture added under build/fixtures/ for preset augmentation',
          }
        }
        return true
      },
    },
  ],
}
