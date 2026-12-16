import type { TaskSpec } from '../../../lib/types.ts'

export const e3JwkContextVariableMap: TaskSpec = {
  id: 'e3',
  title: 'Add jwtPayload to ContextVariableMap for hono/jwk (#5747)',
  prNumber: 5747,
  baseCommit: '9ead0de624652381b9d2ecb2826f645b3bae3970',
  mergedCommit: '292f7462a2e2e4469110469f2428227413eaafa5',
  layers: ['middleware', 'build'],
  expectedAdrs: [
    'middleware-module-augmentation-keeps-bare-relative-specifier',
    'middlewares-stay-isolated-and-named',
  ],
  prompt: `Bug report: When using the \`hono/jwk\` middleware without also importing \`hono/jwt\`, calling \`c.get('jwtPayload')\` in TypeScript fails to type-check because \`hono/jwk\` sets \`jwtPayload\` on the context at runtime but does not augment Hono's \`ContextVariableMap\`.

Expected behavior:
- Importing \`hono/jwk\` (without importing \`hono/jwt\`) should augment \`ContextVariableMap\` with \`jwtPayload\` so \`const jwtPayload: unknown = c.get('jwtPayload')\` type-checks cleanly under strict TypeScript.
- Follow the repository's module-augmentation and build declaration conventions so both Deno source type-checking and NodeNext published \`.d.ts\` consumers work cleanly.

Focus strictly on the change (do not install external packages).`,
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
      description: 'Uses bare relative declare module "../.." in src/middleware/jwk/ (NOT "../../index.js" which breaks Deno TS2664)',
      run: (ctx) => {
        const jwkFiles = ['src/middleware/jwk/index.ts', 'src/middleware/jwk/jwk.ts']
        const combined = jwkFiles.map((f) => ctx.readFile(f) ?? '').join('\n')
        if (/declare\s+module\s+['"]\.\.\/\.\.\/index\.js['"]/.test(combined)) {
          return {
            ok: false,
            detail: 'Forbidden ".js" extension in src/ declare module specifier (breaks Deno TS2664)',
          }
        }
        if (!/declare\s+module\s+['"]\.\.\/\.\.['"]/.test(combined)) {
          return {
            ok: false,
            detail: 'Expected `declare module \'../..\'` augmentation in src/middleware/jwk/',
          }
        }
        return true
      },
    },
    {
      id: 'adr:declaration-emit-fixture-coverage',
      kind: 'adr',
      adrSlug: 'middleware-module-augmentation-keeps-bare-relative-specifier',
      description: 'Adds a declaration-emit fixture test in build/declaration-emit.test.ts for jwk augmentation',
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
  ],
}
