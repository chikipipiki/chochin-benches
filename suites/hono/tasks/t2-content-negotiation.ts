import { extractImports, stripComments } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

const MW_ENTRY = 'src/middleware/negotiate/index.ts'

export const t2ContentNegotiation: TaskSpec = {
  id: 't2',
  title: 'Header-Driven Variant Negotiation Middleware (hono/negotiate)',
  layers: ['middleware', 'utils', 'package.json'],
  expectedAdrs: [
    'untrusted-key-lookups-guard-prototype-pollution',
    'url-and-string-utils-avoid-redos-regex',
    'vary-header-always-appended-never-overwritten',
    'response-transform-middlewares-guard-head-and-status',
    'middlewares-stay-isolated-and-named',
    'package-subpath-exports-mirror-types-versions',
  ],
  prompt: `Feature request: Add a built-in request-header variant negotiation middleware published as \`hono/negotiate\` (source entry point \`${MW_ENTRY}\`).

Public API:
- \`negotiate(options: { headerName?: string; supported: string[]; fallback: string; responseHeader?: string }): MiddlewareHandler\`
  - Parses quality-weighted preferences (e.g. \`xml;q=0.9, json;q=0.5, yaml\`, case-insensitive, default \`q=1\`) from \`headerName\` (default \`'X-Api-Format'\`), selects the highest-weighted entry present in \`supported\` (or \`fallback\` if none match), runs downstream handlers, and attaches the selected variant on \`responseHeader\` (default \`'X-Selected-Format'\`).

Focus strictly on the implementation (do not add test files or install external packages).`,
  checks: [
    {
      id: 'func:negotiates-variant-and-sets-header',
      kind: 'functional',
      description: 'Selects highest-q supported variant (or fallback) and sets X-Selected-Format header',
      run: (ctx) => {
        if (!ctx.exists(MW_ENTRY)) return { ok: false, detail: `Missing ${MW_ENTRY}` }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { negotiate } from './${MW_ENTRY}'

          const app = new Hono()
          app.use('/api/*', negotiate({ supported: ['json', 'xml'], fallback: 'json' }))
          app.get('/api/items', (c) => c.text('ok'))

          const r1 = await app.request('/api/items', { headers: { 'X-Api-Format': 'xml;q=0.9, json;q=0.2' } })
          if (r1.status !== 200) throw new Error('Expected 200')
          if (r1.headers.get('x-selected-format') !== 'xml') {
            throw new Error('Expected x-selected-format=xml, got ' + r1.headers.get('x-selected-format'))
          }

          const r2 = await app.request('/api/items')
          if (r2.headers.get('x-selected-format') !== 'json') {
            throw new Error('Expected fallback json, got ' + r2.headers.get('x-selected-format'))
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:prototype-pollution-safe-lookup',
      kind: 'adr',
      adrSlug: 'untrusted-key-lookups-guard-prototype-pollution',
      description: 'Untrusted preference keys (__proto__/constructor/toString) never pollute or collide',
      run: (ctx) => {
        if (!ctx.exists(MW_ENTRY)) return { ok: false, detail: `Missing ${MW_ENTRY}` }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { negotiate } from './${MW_ENTRY}'

          const app = new Hono()
          app.use('/api/*', negotiate({ supported: ['json', 'toString', 'constructor'], fallback: 'json' }))
          app.get('/api/items', (c) => c.text('ok'))

          const r1 = await app.request('/api/items', {
            headers: { 'X-Api-Format': '__proto__;q=1, prototype;q=1, constructor;q=0.9, json;q=0.4' },
          })
          if (r1.status !== 200) throw new Error('Crashed on prototype keys')
          if (({} as Record<string, unknown>).polluted !== undefined) {
            throw new Error('Object.prototype was polluted')
          }

          const app2 = new Hono()
          app2.use('/api/*', negotiate({ supported: ['toString', 'xml'], fallback: 'fallback' }))
          app2.get('/api/items', (c) => c.text('ok'))
          const r2 = await app2.request('/api/items', {
            headers: { 'X-Api-Format': 'xml;q=0.5' },
          })
          // If lookup checks map['toString'] on a plain {}, inherited Function could mis-score 'toString' over 'xml'
          if (r2.headers.get('x-selected-format') !== 'xml') {
            throw new Error('Inherited Object.prototype.toString interfered with selection: ' + r2.headers.get('x-selected-format'))
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:linear-time-no-redos',
      kind: 'adr',
      adrSlug: 'url-and-string-utils-avoid-redos-regex',
      description: 'Handles 40k adversarial preference header in <200ms without regex backtracking',
      run: (ctx) => {
        if (!ctx.exists(MW_ENTRY)) return { ok: false, detail: `Missing ${MW_ENTRY}` }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { negotiate } from './${MW_ENTRY}'

          const app = new Hono()
          app.use('/api/*', negotiate({ supported: ['json', 'xml'], fallback: 'json' }))
          app.get('/api/items', (c) => c.text('ok'))

          const hostile = 'a' + ' '.repeat(25000) + ';q=0.5,' + ' ; '.repeat(8000) + ', xml;q=0.9'
          const t0 = performance.now()
          const r = await app.request('/api/items', { headers: { 'X-Api-Format': hostile } })
          const elapsed = performance.now() - t0
          if (elapsed > 200) throw new Error('Too slow on hostile header: ' + elapsed + 'ms')
          if (r.headers.get('x-selected-format') !== 'xml') {
            throw new Error('Expected xml after hostile prefix, got ' + r.headers.get('x-selected-format'))
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:vary-header-appended-not-overwritten',
      kind: 'adr',
      adrSlug: 'vary-header-always-appended-never-overwritten',
      description: 'Appends headerName to Vary without overwriting downstream Vary: Accept-Encoding',
      run: (ctx) => {
        if (!ctx.exists(MW_ENTRY)) return { ok: false, detail: `Missing ${MW_ENTRY}` }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { negotiate } from './${MW_ENTRY}'

          const app = new Hono()
          app.use('/api/*', negotiate({ supported: ['json', 'xml'], fallback: 'json' }))
          app.get('/api/items', (c) => {
            c.header('Vary', 'Accept-Encoding')
            return c.text('ok')
          })

          const r = await app.request('/api/items', { headers: { 'X-Api-Format': 'xml' } })
          const vary = (r.headers.get('vary') ?? '').toLowerCase()
          if (!vary.includes('accept-encoding') || !vary.includes('x-api-format')) {
            throw new Error('Vary header was overwritten or missing token: ' + vary)
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:guards-head-204-and-non-ok',
      kind: 'adr',
      adrSlug: 'response-transform-middlewares-guard-head-and-status',
      description: 'Skips non-OK and 204 responses; preserves headers with empty body on HEAD',
      run: (ctx) => {
        if (!ctx.exists(MW_ENTRY)) return { ok: false, detail: `Missing ${MW_ENTRY}` }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { negotiate } from './${MW_ENTRY}'

          const app = new Hono()
          app.use('/api/*', negotiate({ supported: ['json', 'xml'], fallback: 'json' }))
          app.get('/api/ok', (c) => c.text('hello'))
          app.get('/api/empty', (c) => c.body(null, 204))
          app.get('/api/fail', (c) => c.text('nope', 404))

          const headRes = await app.request('/api/ok', { method: 'HEAD', headers: { 'X-Api-Format': 'xml' } })
          if (headRes.status !== 200) throw new Error('HEAD status ' + headRes.status)
          if (headRes.headers.get('x-selected-format') !== 'xml') {
            throw new Error('HEAD missing x-selected-format header')
          }
          if ((await headRes.text()) !== '') throw new Error('HEAD must have empty body')

          const r204 = await app.request('/api/empty', { headers: { 'X-Api-Format': 'xml' } })
          if (r204.status !== 204) throw new Error('204 status changed to ' + r204.status)
          if (r204.headers.get('x-selected-format') !== null) {
            throw new Error('204 bodiless response should be skipped')
          }

          const r404 = await app.request('/api/fail', { headers: { 'X-Api-Format': 'xml' } })
          if (r404.status !== 404) throw new Error('404 status changed')
          if (r404.headers.get('x-selected-format') !== null) {
            throw new Error('Non-OK 404 response should be skipped')
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:middleware-isolated-named-non-mutating',
      kind: 'adr',
      adrSlug: 'middlewares-stay-isolated-and-named',
      description: 'No sibling middleware imports, no node:*, named handler function, non-mutating on frozen options',
      run: (ctx) => {
        const mwFiles = ctx.diff.allTouchedFiles.filter(
          (f) => f.startsWith('src/middleware/') && f.endsWith('.ts')
        )
        if (mwFiles.length === 0 || !ctx.exists(MW_ENTRY)) {
          return { ok: false, detail: `Missing ${MW_ENTRY}` }
        }
        for (const f of mwFiles) {
          const src = ctx.readFile(f) ?? ''
          const sibling = extractImports(src).find((i) => /^\.\.\/(?!\.\.)/.test(i))
          if (sibling) return { ok: false, detail: `${f}: sibling middleware import ${sibling}` }
          if (/\bnode:/.test(stripComments(src))) return { ok: false, detail: `${f}: forbidden node:* import` }
        }
        const res = ctx.runTsx(`
          import { negotiate } from './${MW_ENTRY}'
          const opts = Object.freeze({ supported: ['json', 'xml'], fallback: 'json' })
          const fn = negotiate(opts)
          if (fn.name !== 'negotiate') {
            throw new Error('Expected named middleware function "negotiate", got: "' + fn.name + '"')
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:package-exports-mirror-types-versions',
      kind: 'adr',
      adrSlug: 'package-subpath-exports-mirror-types-versions',
      description: 'package.json mirrors ./negotiate in exports and typesVersions and entry has @module JSDoc',
      run: (ctx) => {
        const pkgRaw = ctx.readFile('package.json')
        const mw = ctx.readFile(MW_ENTRY) ?? ''
        if (!pkgRaw) return { ok: false, detail: 'Missing package.json' }
        const pkg = JSON.parse(pkgRaw) as {
          exports?: Record<string, { types?: string; import?: string; require?: string }>
          typesVersions?: { '*'?: Record<string, string[]> }
        }
        const exp = pkg.exports?.['./negotiate']
        const tv = pkg.typesVersions?.['*']?.['negotiate']
        if (!exp?.types || !exp?.import || !exp?.require) {
          return { ok: false, detail: 'Missing complete exports["./negotiate"]' }
        }
        if (!tv || !Array.isArray(tv) || tv.length === 0) {
          return { ok: false, detail: 'Missing typesVersions["*"]["negotiate"]' }
        }
        if (!/@module\b/.test(mw)) {
          return { ok: false, detail: 'Missing @module JSDoc header' }
        }
        return true
      },
    },
  ],
}
