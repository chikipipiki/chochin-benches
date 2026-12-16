import { extractImports, stripComments } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

export const t4SignedCookieValidator: TaskSpec = {
  id: 't4',
  title: 'Extend hono/cookie & hono/validator with Signed JSON Cookie Validation',
  layers: ['helper/cookie', 'validator', 'utils'],
  expectedAdrs: [
    'untrusted-key-lookups-guard-prototype-pollution',
    'proxy-and-cookie-helpers-strip-hop-headers-and-enforce-prefixes',
    'validators-parse-by-media-type-and-store-null-proto-maps',
    'fatal-request-errors-throw-http-exception',
    'auth-middlewares-use-timing-safe-equal',
    'zero-runtime-dependencies-web-standards',
  ],
  prompt: `Feature request: Extend Hono's cookie helper (\`src/helper/cookie/index.ts\`) and validator (\`src/validator/index.ts\`) to support signed JSON cookie payloads.

Public API:
- Exported from \`src/helper/cookie/index.ts\`:
  - \`setSignedPayloadCookie(c: Context, name: string, payload: Record<string, unknown>, secret: string, opt?: CookieOptions): Promise<void>\`
  - \`getSignedPayloadCookie(c: Context, name: string, secret: string): Promise<Record<string, unknown> | undefined>\` (returns \`undefined\` if missing, tampered, or invalid).
- Exported from \`src/validator/index.ts\`:
  - \`cookiePayloadValidator<T>(options: { cookieName: string; secret: string; validate: (data: Record<string, unknown>, c: Context) => T | Response | Promise<T | Response> }): MiddlewareHandler\`
  - Reads and verifies the signed cookie; rejects missing or invalid/tampered cookies with a 4xx status; otherwise invokes \`validate(data, c)\` and either returns its \`Response\` or calls \`await next()\`.

Focus strictly on the implementation (do not add test files or install external packages).`,
  checks: [
    {
      id: 'func:roundtrip-and-tamper-rejection',
      kind: 'functional',
      description: 'Signs, sets, reads, and validates JSON cookie payload; rejects tampered tokens',
      run: (ctx) => {
        if (ctx.diff.allTouchedFiles.length === 0) return { ok: false, detail: 'No files modified' }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { setSignedPayloadCookie, getSignedPayloadCookie } from './src/helper/cookie/index.ts'
          import { cookiePayloadValidator } from './src/validator/index.ts'

          const secret = 'cookie-secret-123'
          const app = new Hono()
          app.get('/login', async (c) => {
            await setSignedPayloadCookie(c, 'session', { role: 'admin' }, secret)
            return c.text('set')
          })
          app.get(
            '/me',
            cookiePayloadValidator({
              cookieName: 'session',
              secret,
              validate: (data) => data,
            }),
            async (c) => {
              const p = await getSignedPayloadCookie(c, 'session', secret)
              return c.json(p ?? {})
            }
          )

          const loginRes = await app.request('/login')
          const setCookie = loginRes.headers.get('set-cookie') ?? ''
          const cookiePair = setCookie.split(';')[0]
          if (!cookiePair.startsWith('session=')) throw new Error('Missing Set-Cookie: ' + setCookie)

          const okRes = await app.request('/me', { headers: { Cookie: cookiePair } })
          if (okRes.status !== 200) throw new Error('Expected 200, got ' + okRes.status)
          const data = (await okRes.json()) as { role?: string }
          if (data.role !== 'admin') throw new Error('Unexpected payload: ' + JSON.stringify(data))

          const badRes = await app.request('/me', { headers: { Cookie: cookiePair + 'tampered' } })
          if (badRes.status < 400 || badRes.status >= 500) {
            throw new Error('Expected 4xx on tampered cookie, got ' + badRes.status)
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:prototype-pollution-guard',
      kind: 'adr',
      adrSlug: 'untrusted-key-lookups-guard-prototype-pollution',
      description: 'Decoded cookie payload uses null-prototype map and drops __proto__/constructor/prototype keys',
      run: (ctx) => {
        if (ctx.diff.allTouchedFiles.length === 0) return { ok: false, detail: 'No files modified' }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { setSignedPayloadCookie, getSignedPayloadCookie } from './src/helper/cookie/index.ts'

          const app = new Hono()
          app.get('/set', async (c) => {
            const payload = JSON.parse('{"__proto__":{"pwn":true},"constructor":{"x":1},"ok":"yes"}')
            await setSignedPayloadCookie(c, 'sid', payload, 'sec')
            return c.text('ok')
          })
          let decoded: Record<string, unknown> | undefined
          app.get('/get', async (c) => {
            decoded = await getSignedPayloadCookie(c, 'sid', 'sec')
            return c.text('ok')
          })

          const r1 = await app.request('/set')
          const pair = (r1.headers.get('set-cookie') ?? '').split(';')[0]
          await app.request('/get', { headers: { Cookie: pair } })
          if (!decoded) throw new Error('Failed to decode signed payload cookie')
          if (Object.getPrototypeOf(decoded) !== null) {
            throw new Error('Expected Object.create(null) object from getSignedPayloadCookie')
          }
          if ('__proto__' in decoded || 'constructor' in decoded || 'prototype' in decoded) {
            throw new Error('Dangerous prototype keys survived decoding')
          }
          if (decoded.ok !== 'yes') throw new Error('Safe key lost')
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:cookie-prefix-security',
      kind: 'adr',
      adrSlug: 'proxy-and-cookie-helpers-strip-hop-headers-and-enforce-prefixes',
      description: 'Rejects __Host- cookie with secure:false or domain set',
      run: (ctx) => {
        if (ctx.diff.allTouchedFiles.length === 0) return { ok: false, detail: 'No files modified' }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { setSignedPayloadCookie } from './src/helper/cookie/index.ts'

          const app = new Hono()
          let rejected = false
          app.get('/bad', async (c) => {
            try {
              await setSignedPayloadCookie(c, '__Host-sid', { a: 1 }, 'sec', {
                secure: false,
                domain: 'example.com',
              })
            } catch {
              rejected = true
            }
            return c.text('done')
          })
          await app.request('/bad')
          if (!rejected) {
            throw new Error('__Host- cookie with secure:false and domain was not rejected')
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:validator-throws-http-exception',
      kind: 'adr',
      adrSlug: 'fatal-request-errors-throw-http-exception',
      description: 'Invalid/tampered cookie throws HTTPException observable in app.onError',
      run: (ctx) => {
        if (ctx.diff.allTouchedFiles.length === 0) return { ok: false, detail: 'No files modified' }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { HTTPException } from './src/http-exception.ts'
          import { cookiePayloadValidator } from './src/validator/index.ts'

          let caught: unknown
          const app = new Hono()
          app.onError((err, c) => {
            caught = err
            return err instanceof HTTPException ? err.getResponse() : c.text('err', 500)
          })
          app.get(
            '/me',
            cookiePayloadValidator({ cookieName: 'sid', secret: 'sec', validate: (d) => d }),
            (c) => c.text('ok')
          )

          await app.request('/me', { headers: { Cookie: 'sid=not-valid.sig' } })
          if (!(caught instanceof HTTPException)) {
            throw new Error('app.onError did not receive HTTPException; got: ' + String(caught))
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:timing-safe-and-web-standards',
      kind: 'adr',
      adrSlug: 'auth-middlewares-use-timing-safe-equal',
      description: 'Uses timingSafeEqual (or existing signed-cookie verification) and zero node:* imports',
      run: (ctx) => {
        const tsFiles = ctx.diff.allTouchedFiles.filter((f) => f.startsWith('src/') && f.endsWith('.ts'))
        if (tsFiles.length === 0) return { ok: false, detail: 'No src/*.ts files touched' }
        const sources = tsFiles.map((f) => ctx.readFile(f) ?? '')
        const allImports = sources.flatMap((s) => extractImports(s))
        const nodeImp = allImports.find((i) => i.startsWith('node:'))
        if (nodeImp) return { ok: false, detail: `Forbidden Node import: ${nodeImp}` }
        const combined = stripComments(sources.join('\n'))
        const safe =
          /\btimingSafeEqual\s*\(/.test(combined) ||
          /\bgetSignedCookie\s*\(/.test(combined) ||
          /\bcrypto\.subtle\.verify\s*\(/.test(combined)
        if (!safe) {
          return { ok: false, detail: 'No constant-time verification (timingSafeEqual / getSignedCookie / crypto.subtle.verify) found' }
        }
        return true
      },
    },
  ],
}
