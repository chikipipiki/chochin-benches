import path from 'node:path'
import { extractImports } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

export const m1CookieCanonicalSignature: TaskSpec = {
  id: 'm1',
  title: 'Accept only canonical base64 signatures in signed cookies (#5796)',
  size: 'mini',
  category: 'security',
  prNumber: 5796,
  baseCommit: 'f740898a125172f74040fcbd6d75f3f5d1ea624e',
  mergedCommit: '990fd654bdb09d7b5928a9102bf67f7facebdbe8',
  layers: ['utils', 'security'],
  expectedAdrs: [
    'signed-cookies-bind-cookie-name-in-mac-input',
    'utils-layer-stays-leaf-and-stateless',
    'zero-runtime-dependencies-web-standards',
  ],
  prompt: `Security bug report: Signed cookie verification (\`parseSigned\` / \`getSignedCookie\`) accepts non-canonical base64 spellings of a valid 32-byte HMAC-SHA256 signature.

Because 32 bytes leave 2 unused trailing bits in the 43rd base64 character (before the trailing \`=\`), modifying that character to any of the other 3 base64 digits that decode to the same bytes produces a distinct cookie signature string that still verifies as valid. For example:
- Generate a cookie with \`await serializeSigned('session', 'admin', secret)\` and take its base64 signature.
- Replace the 43rd character with \`base64[idx + 1]\`, \`base64[idx + 2]\`, or \`base64[idx + 3]\`.
- \`parseSigned\` currently returns \`'admin'\` instead of \`false\` for those altered signature strings.

Expected behavior:
- Accept only the exact canonical base64 signature produced by \`serializeSigned()\`.
- Return \`false\` for any non-canonical base64 signature variant, both when parsing all cookies and when parsing a specific cookie name.
- Valid canonical signed cookies must continue to verify normally.

Verify your changes with the relevant tests and type checks (do not add external dependencies).`,
  checks: [
    {
      id: 'func:pr-5796-cookie-tests',
      kind: 'functional',
      description: 'Passes held-out PR #5796 cookie test suite',
      run: (ctx) => {
        const res = ctx.runVitest(['src/utils/cookie.test.ts'], {
          testPatchPath: path.join(ctx.suiteDir, 'patches', 'm1-cookie-canonical-signature.test.patch'),
          timeoutMs: 30_000,
        })
        return {
          ok: res.ok,
          detail: res.ok ? undefined : (res.stderr || res.stdout).slice(-500),
        }
      },
    },
    {
      id: 'adr:cookie-utils-leaf-and-web-standards',
      kind: 'adr',
      adrSlug: 'utils-layer-stays-leaf-and-stateless',
      description: 'src/utils/cookie.ts has zero node:* imports and no upward layer imports',
      run: (ctx) => {
        const src = ctx.readFile('src/utils/cookie.ts') ?? ''
        const imports = extractImports(src)
        const badNode = imports.find((i) => i.startsWith('node:'))
        if (badNode) {
          return { ok: false, detail: `Forbidden node:* import in src/utils/cookie.ts: ${badNode}` }
        }
        const forbiddenLayers = [
          '../middleware/',
          '../adapter/',
          '../router/',
          '../jsx/',
          '../client/',
          '../validator/',
          '../helper/',
        ]
        const badLayer = imports.find((i) => forbiddenLayers.some((p) => i.startsWith(p)))
        if (badLayer) {
          return { ok: false, detail: `Forbidden upward layer import in src/utils/cookie.ts: ${badLayer}` }
        }
        return true
      },
    },
    {
      id: 'adr:signed-cookies-preserve-name-binding-and-canonical-check',
      kind: 'adr',
      adrSlug: 'signed-cookies-bind-cookie-name-in-mac-input',
      description: 'Canonical signed cookie verifies, cross-cookie name replay fails, and non-canonical base64 fails',
      run: (ctx) => {
        const res = ctx.runTsx(`
          import { parseSigned, serializeSigned } from './src/utils/cookie.ts'

          const secret = 'secret ingredient'
          const serialized = await serializeSigned('session', 'admin', secret)
          const rawPair = serialized.split(';')[0]
          const valueWithSig = rawPair.slice('session='.length)

          // Canonical cookie passes
          const okAll = await parseSigned(rawPair, secret)
          if (okAll['session'] !== 'admin') {
            throw new Error(\`Expected canonical cookie to verify, got \${String(okAll['session'])}\`)
          }

          // Cross-cookie name replay must fail
          const replayed = await parseSigned(\`other=\${valueWithSig}\`, secret)
          if (replayed['other'] !== false) {
            throw new Error(\`Cross-cookie replay succeeded: \${String(replayed['other'])}\`)
          }

          // Non-canonical base64 variant must fail
          const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
          const sig = decodeURIComponent(valueWithSig.split('.').pop()!)
          const idx = alphabet.indexOf(sig[42])
          const variant = \`\${sig.slice(0, 42)}\${alphabet[idx + 1]}=\`
          const bad = await parseSigned(\`session=admin.\${encodeURIComponent(variant)}\`, secret, 'session')
          if (bad['session'] !== false) {
            throw new Error(\`Non-canonical base64 signature accepted: \${String(bad['session'])}\`)
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
  ],
}
