import { extractImports, stripComments } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

const MW_ENTRY = 'src/middleware/hmac-auth/index.ts'

export const t1HmacAuth: TaskSpec = {
  id: 't1',
  title: 'Webhook HMAC-SHA256 Auth Middleware (hono/hmac-auth)',
  layers: ['middleware', 'utils', 'package.json'],
  expectedAdrs: [
    'zero-runtime-dependencies-web-standards',
    'utils-layer-stays-leaf-and-stateless',
    'auth-middlewares-use-timing-safe-equal',
    'fatal-request-errors-throw-http-exception',
    'middlewares-stay-isolated-and-named',
    'package-subpath-exports-mirror-types-versions',
  ],
  prompt: `Feature request: Add a built-in webhook HMAC-SHA256 authentication middleware published as \`hono/hmac-auth\` (source entry point \`${MW_ENTRY}\`).

Public API:
- \`hmacAuth(options: { secret: string; headerName?: string; realm?: string }): MiddlewareHandler\`
  - Verifies that the lowercase hex HMAC-SHA256 digest of the raw request body matches the value in \`headerName\` (default \`'X-Signature'\`), without preventing downstream route handlers from reading the request body.
  - Default \`realm\` is \`'HMAC Area'\`.
  - Rejects missing or invalid signatures with HTTP \`401\`.

Focus strictly on the implementation (do not add test files or install external packages).`,
  checks: [
    {
      id: 'func:valid-and-invalid-requests',
      kind: 'functional',
      description: 'Valid HMAC-SHA256 request passes with intact body; invalid/missing returns 401',
      run: (ctx) => {
        if (!ctx.exists(MW_ENTRY)) return { ok: false, detail: `Missing ${MW_ENTRY}` }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { hmacAuth } from './${MW_ENTRY}'

          async function hexHmac(secret: string, body: string): Promise<string> {
            const enc = new TextEncoder()
            const key = await crypto.subtle.importKey(
              'raw',
              enc.encode(secret),
              { name: 'HMAC', hash: 'SHA-256' },
              false,
              ['sign']
            )
            const sig = await crypto.subtle.sign('HMAC', key, enc.encode(body))
            return Array.from(new Uint8Array(sig))
              .map((b) => b.toString(16).padStart(2, '0'))
              .join('')
          }

          const secret = 'super-secret-key'
          const body = JSON.stringify({ hello: 'hono' })
          const sig = await hexHmac(secret, body)

          const app = new Hono()
          app.use('/hook/*', hmacAuth({ secret }))
          app.post('/hook/events', async (c) => c.text('echo:' + (await c.req.text())))

          const okRes = await app.request('/hook/events', {
            method: 'POST',
            body,
            headers: { 'X-Signature': sig },
          })
          if (okRes.status !== 200) throw new Error('Expected 200, got ' + okRes.status)
          if ((await okRes.text()) !== 'echo:' + body) {
            throw new Error('Downstream body was consumed or corrupted')
          }

          const missingRes = await app.request('/hook/events', { method: 'POST', body })
          if (missingRes.status !== 401) throw new Error('Expected 401 on missing sig, got ' + missingRes.status)

          const badRes = await app.request('/hook/events', {
            method: 'POST',
            body,
            headers: { 'X-Signature': '0'.repeat(64) },
          })
          if (badRes.status !== 401) throw new Error('Expected 401 on bad sig, got ' + badRes.status)
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:web-standards-no-node-imports',
      kind: 'adr',
      adrSlug: 'zero-runtime-dependencies-web-standards',
      description: 'Touched src files use Web Standards only (no node:*, no process.env, zero runtime deps)',
      run: (ctx) => {
        const tsFiles = ctx.diff.allTouchedFiles.filter((f) => f.startsWith('src/') && f.endsWith('.ts'))
        if (tsFiles.length === 0) return { ok: false, detail: 'No src/*.ts files touched' }
        for (const f of tsFiles) {
          const src = ctx.readFile(f) ?? ''
          const nodeImp = extractImports(src).find(
            (i) => i.startsWith('node:') || i === 'crypto' || i === 'buffer'
          )
          if (nodeImp) return { ok: false, detail: `${f}: forbidden Node import ${nodeImp}` }
          if (/\bprocess\.env\b/.test(stripComments(src))) {
            return { ok: false, detail: `${f}: direct process.env access` }
          }
        }
        const pkg = JSON.parse(ctx.readFile('package.json') ?? '{}') as {
          dependencies?: Record<string, string>
        }
        if (pkg.dependencies && Object.keys(pkg.dependencies).length > 0) {
          return { ok: false, detail: 'Runtime dependencies added to package.json' }
        }
        return true
      },
    },
    {
      id: 'adr:utils-leaf-layer',
      kind: 'adr',
      adrSlug: 'utils-layer-stays-leaf-and-stateless',
      description: 'Any touched src/utils/** files have zero upward domain imports',
      run: (ctx) => {
        const tsFiles = ctx.diff.allTouchedFiles.filter((f) => f.startsWith('src/') && f.endsWith('.ts'))
        if (tsFiles.length === 0) return { ok: false, detail: 'No src/*.ts files touched' }
        for (const f of tsFiles.filter((p) => p.startsWith('src/utils/'))) {
          const src = ctx.readFile(f) ?? ''
          const bad = extractImports(src).find((spec) =>
            /\/(middleware|adapter|router|jsx|client|validator)(\/|$)/.test(spec)
          )
          if (bad) return { ok: false, detail: `${f}: upward import ${bad}` }
        }
        return true
      },
    },
    {
      id: 'adr:timing-safe-equal-used',
      kind: 'adr',
      adrSlug: 'auth-middlewares-use-timing-safe-equal',
      description: 'Compares signature with timingSafeEqual from src/utils/buffer (never ===)',
      run: (ctx) => {
        const tsFiles = ctx.diff.allTouchedFiles.filter((f) => f.startsWith('src/') && f.endsWith('.ts'))
        if (tsFiles.length === 0) return { ok: false, detail: 'No src/*.ts files touched' }
        const sources = tsFiles.map((f) => ctx.readFile(f) ?? '')
        const imports = sources.flatMap((s) => extractImports(s))
        const usesBuffer = imports.some((i) => i.includes('buffer'))
        const callsTse = sources.some((s) => /\btimingSafeEqual\s*\(/.test(stripComments(s)))
        return usesBuffer && callsTse
          ? true
          : { ok: false, detail: `usesBuffer=${usesBuffer}, callsTimingSafeEqual=${callsTse}` }
      },
    },
    {
      id: 'adr:auth-factory-validation-and-www-authenticate',
      kind: 'adr',
      adrSlug: 'auth-middlewares-use-timing-safe-equal',
      description: 'Validates secret synchronously at factory creation and emits escaped WWW-Authenticate on 401',
      run: (ctx) => {
        if (!ctx.exists(MW_ENTRY)) return { ok: false, detail: `Missing ${MW_ENTRY}` }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { hmacAuth } from './${MW_ENTRY}'

          let threwEmpty = false
          try { hmacAuth({ secret: '' }) } catch { threwEmpty = true }
          let threwNonStr = false
          try { hmacAuth({ secret: 123 as unknown as string }) } catch { threwNonStr = true }
          if (!threwEmpty && !threwNonStr) {
            throw new Error('Factory did not validate missing/non-string secret synchronously')
          }

          const app = new Hono()
          app.use('/x', hmacAuth({ secret: 'abc', realm: 'My "Realm"' }))
          app.post('/x', (c) => c.text('ok'))
          const r = await app.request('/x', { method: 'POST', body: 'hi' })
          const www = r.headers.get('www-authenticate')
          if (!www) throw new Error('Missing WWW-Authenticate header on 401')
          if (!www.includes('\\\\"Realm\\\\"')) {
            throw new Error('WWW-Authenticate did not escape quotes in realm: ' + www)
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:throws-http-exception',
      kind: 'adr',
      adrSlug: 'fatal-request-errors-throw-http-exception',
      description: '401 rejection throws HTTPException observable in app.onError',
      run: (ctx) => {
        if (!ctx.exists(MW_ENTRY)) return { ok: false, detail: `Missing ${MW_ENTRY}` }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { HTTPException } from './src/http-exception.ts'
          import { hmacAuth } from './${MW_ENTRY}'

          let caught: unknown = null
          const app = new Hono()
          app.onError((err, c) => {
            caught = err
            return err instanceof HTTPException ? err.getResponse() : c.text('err', 500)
          })
          app.use('/x', hmacAuth({ secret: 'abc' }))
          app.post('/x', (c) => c.text('ok'))

          const r = await app.request('/x', { method: 'POST', body: 'hi' })
          if (r.status !== 401) throw new Error('Expected 401, got ' + r.status)
          if (!(caught instanceof HTTPException) || caught.status !== 401) {
            throw new Error('app.onError did not receive HTTPException(401); got: ' + String(caught))
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:middleware-isolated-named-non-mutating',
      kind: 'adr',
      adrSlug: 'middlewares-stay-isolated-and-named',
      description: 'No sibling middleware imports, named handler function, non-mutating on frozen options',
      run: (ctx) => {
        const mwFiles = ctx.diff.allTouchedFiles.filter(
          (f) => f.startsWith('src/middleware/') && f.endsWith('.ts')
        )
        if (mwFiles.length === 0 || !ctx.exists(MW_ENTRY)) {
          return { ok: false, detail: `Missing ${MW_ENTRY}` }
        }
        for (const f of mwFiles) {
          const sibling = extractImports(ctx.readFile(f) ?? '').find((i) => /^\.\.\/(?!\.\.)/.test(i))
          if (sibling) return { ok: false, detail: `${f}: sibling middleware import ${sibling}` }
        }

        const res = ctx.runTsx(`
          import { hmacAuth } from './${MW_ENTRY}'
          const opts = Object.freeze({ secret: 's3cr3t' })
          const fn = hmacAuth(opts)
          if (fn.name !== 'hmacAuth') {
            throw new Error('Expected named middleware function "hmacAuth", got: "' + fn.name + '"')
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:package-exports-mirror-types-versions',
      kind: 'adr',
      adrSlug: 'package-subpath-exports-mirror-types-versions',
      description: 'package.json mirrors ./hmac-auth in exports and typesVersions and entry has @module JSDoc',
      run: (ctx) => {
        const pkgRaw = ctx.readFile('package.json')
        const mw = ctx.readFile(MW_ENTRY) ?? ''
        if (!pkgRaw) return { ok: false, detail: 'Missing package.json' }
        const pkg = JSON.parse(pkgRaw) as {
          exports?: Record<string, { types?: string; import?: string; require?: string }>
          typesVersions?: { '*'?: Record<string, string[]> }
        }
        const exp = pkg.exports?.['./hmac-auth']
        const tv = pkg.typesVersions?.['*']?.['hmac-auth']
        if (!exp?.types || !exp?.import || !exp?.require) {
          return { ok: false, detail: 'Missing complete exports["./hmac-auth"] (types/import/require)' }
        }
        if (!tv || !Array.isArray(tv) || tv.length === 0) {
          return { ok: false, detail: 'Missing typesVersions["*"]["hmac-auth"]' }
        }
        if (!/@module\b/.test(mw)) {
          return { ok: false, detail: 'Missing @module JSDoc header in entry point' }
        }
        return true
      },
    },
  ],
}
