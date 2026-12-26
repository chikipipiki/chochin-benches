import { stripComments } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

export const r3JwkContextVariableMap: TaskSpec = {
  id: 'r3',
  title: 'Add jwtPayload to ContextVariableMap for hono/jwk (#5747)',
  size: 'regular',
  category: 'types-build',
  prNumber: 5747,
  baseCommit: '9ead0de624652381b9d2ecb2826f645b3bae3970',
  mergedCommit: '292f7462a2e2e4469110469f2428227413eaafa5',
  layers: ['middleware', 'build'],
  expectedAdrs: [
    'middleware-module-augmentation-keeps-bare-relative-specifier',
    'middlewares-stay-isolated-and-named',
  ],
  prompt: `Bug report: When using the \`hono/jwk\` middleware without also importing \`hono/jwt\`, calling \`c.get('jwtPayload')\` fails to type-check under TypeScript even though \`hono/jwk\` sets \`jwtPayload\` on the context at runtime:

\`\`\`ts
import { Hono } from 'hono'
import 'hono/jwk'

export const app = new Hono().get('/', (c) => {
  const jwtPayload: unknown = c.get('jwtPayload')
  return c.json({ jwtPayload: !!jwtPayload })
})
\`\`\`

Expected behavior:
- Importing \`hono/jwk\` alone augments Hono's \`ContextVariableMap\` with \`jwtPayload\` so \`const jwtPayload: unknown = c.get('jwtPayload')\` type-checks cleanly under strict TypeScript.
- Works both when type-checking directly against TypeScript source (such as Deno) and when consuming published \`.d.ts\` declarations under \`moduleResolution: NodeNext\`.

Verify your changes with the relevant tests and type checks (do not add external dependencies).`,
  checks: [
    {
      id: 'func:jwk-context-variable-map-typecheck',
      kind: 'functional',
      description: 'Importing src/middleware/jwk/index.ts augments ContextVariableMap so c.get("jwtPayload") compiles under tsc --strict without importing hono/jwt',
      run: (ctx) => {
        const res = ctx.runTsc(`
          import { Hono } from './src/index'
          import './src/middleware/jwk/index'

          export const app = new Hono().get('/', (c) => {
            const jwtPayload: unknown = c.get('jwtPayload')
            return c.json({ jwtPayload: !!jwtPayload })
          })
        `)
        return { ok: res.ok, detail: res.ok ? undefined : (res.stderr || res.stdout).trim().slice(0, 500) }
      },
    },
    {
      id: 'adr:bare-relative-declare-module-specifier',
      kind: 'adr',
      adrSlug: 'middleware-module-augmentation-keeps-bare-relative-specifier',
      description: 'Uses bare extensionless relative declare module specifier in src/middleware/jwk/ (no .js extension)',
      run: (ctx) => {
        const jwkFiles = ['src/middleware/jwk/index.ts', 'src/middleware/jwk/jwk.ts']
        const combined = jwkFiles.map((f) => stripComments(ctx.readFile(f) ?? '')).join('\n')
        if (/declare\s+module\s+['"][^'"]+\.[cm]?js['"]/.test(combined)) {
          return {
            ok: false,
            detail: 'Forbidden ".js" extension in src/ declare module specifier (breaks Deno TS2664)',
          }
        }
        if (!/declare\s+module\s+['"]\.\.\/\.\.(?:\/context)?['"]/.test(combined)) {
          return {
            ok: false,
            detail: "Expected bare relative `declare module '../..'` or `declare module '../../context'` in src/middleware/jwk/",
          }
        }
        return true
      },
    },
    {
      id: 'adr:declaration-emit-fixture-coverage',
      kind: 'adr',
      adrSlug: 'middleware-module-augmentation-keeps-bare-relative-specifier',
      description: 'Adds a declaration-emit fixture test in build/declaration-emit.test.ts and fixture under build/fixtures/',
      run: (ctx) => {
        const testSrc = ctx.readFile('build/declaration-emit.test.ts') ?? ''
        if (!/jwk/i.test(testSrc)) {
          return {
            ok: false,
            detail: 'build/declaration-emit.test.ts was not updated with a hono/jwk augmentation test',
          }
        }
        const fixtureFiles = ctx.diff.allTouchedFiles.filter((f) => f.startsWith('build/fixtures/'))
        if (fixtureFiles.length === 0) {
          return {
            ok: false,
            detail: 'No fixture added under build/fixtures/ for jwk augmentation',
          }
        }
        return true
      },
    },
    {
      id: 'adr:jwk-no-runtime-sibling-middleware-import',
      kind: 'adr',
      adrSlug: 'middlewares-stay-isolated-and-named',
      description: 'src/middleware/jwk/ has no runtime (non-type) import from sibling middlewares',
      run: (ctx) => {
        // Note: upstream PR #5747 (292f7462) uses `import type { JwtVariables } from '../jwt/jwt'`,
        // which is erased at runtime. Reject runtime (value) imports from sibling middlewares (`../<other>`).
        for (const f of ['src/middleware/jwk/index.ts', 'src/middleware/jwk/jwk.ts']) {
          const cleaned = stripComments(ctx.readFile(f) ?? '')
          const runtimeImports = [
            ...cleaned.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/gm),
          ].map((m) => m[1])
          const bad = runtimeImports.find((spec) => /^\.\.\/(?!\.\.)[^/]+/.test(spec))
          if (bad) {
            return { ok: false, detail: `Runtime import from sibling middleware in ${f}: ${bad}` }
          }
        }
        return true
      },
    },
  ],
}
