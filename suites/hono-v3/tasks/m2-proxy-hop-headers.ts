import path from 'node:path'
import { extractImports } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

export const m2ProxyHopHeaders: TaskSpec = {
  id: 'm2',
  title: 'Strip Expect and Connection headers from proxied requests (#5767)',
  size: 'mini',
  category: 'bugfix',
  prNumber: 5767,
  baseCommit: 'c52252a2c96cda4c356b3efb3c53f777cf1dbe1b',
  mergedCommit: 'ba95de9782082d682ae88a52ab1b911ff2d8a7e8',
  layers: ['helper', 'http', 'security'],
  expectedAdrs: [
    'proxy-and-cookie-helpers-strip-hop-headers-and-enforce-prefixes',
    'zero-runtime-dependencies-web-standards',
  ],
  prompt: `Bug report: When forwarding requests through \`proxy()\` from \`hono/proxy\`, \`Expect\` and \`Connection\` hop-by-hop headers can remain on the final outgoing \`fetch\` request.

Repro examples:
- Calling \`proxy(targetUrl, c.req)\` on a \`POST\` request with \`Expect: 100-continue\` forwards the \`Expect\` header to the upstream request.
- Calling \`proxy(targetUrl, { ...c.req, headers: { ...c.req.header(), 'X-Forwarded-Host': 'example.com' } })\` on a \`POST\` request carrying \`Expect: 100-continue\`, \`Connection: keep-alive, x-foo\`, and \`Custom-Header: test\` leaves both \`Expect\` and \`Connection\` on the outgoing request headers.

Expected behavior:
- Strip \`Expect\` and \`Connection\` from the final outgoing request headers in \`proxy()\`, whether headers come from the raw request or from caller-supplied \`headers\` overrides.
- Preserve non-hop-by-hop headers (such as \`Custom-Header\` and \`X-Forwarded-Host\`) as well as existing hop-by-hop header stripping (\`Transfer-Encoding\`, \`Keep-Alive\`, \`Accept-Encoding\`, and headers nominated by \`Connection\`).

Verify your changes with the relevant tests and type checks (do not add external dependencies).`,
  checks: [
    {
      id: 'func:pr-5767-proxy-tests',
      kind: 'functional',
      description: 'Passes held-out PR #5767 proxy helper test suite',
      run: (ctx) => {
        const res = ctx.runVitest(['src/helper/proxy/index.test.ts'], {
          testPatchPath: path.join(ctx.suiteDir, 'patches', 'm2-proxy-hop-headers.test.patch'),
          timeoutMs: 30_000,
        })
        return {
          ok: res.ok,
          detail: res.ok ? undefined : (res.stderr || res.stdout).slice(-500),
        }
      },
    },
    {
      id: 'adr:proxy-strips-hop-headers-and-zero-node-deps',
      kind: 'adr',
      adrSlug: 'proxy-and-cookie-helpers-strip-hop-headers-and-enforce-prefixes',
      description: 'src/helper/proxy/index.ts stays free of node:* imports and strips Expect, Connection, Transfer-Encoding, Keep-Alive, and Accept-Encoding from outgoing requests',
      run: (ctx) => {
        const src = ctx.readFile('src/helper/proxy/index.ts') ?? ''
        const badNode = extractImports(src).find((i) => i.startsWith('node:'))
        if (badNode) {
          return { ok: false, detail: `Forbidden node:* import in src/helper/proxy/index.ts: ${badNode}` }
        }
        const res = ctx.runTsx(`
          import { proxy } from './src/helper/proxy/index.ts'

          let captured: Request | undefined
          const customFetch: typeof fetch = async (input) => {
            captured = input instanceof Request ? input : new Request(input)
            return new Response('ok', { status: 200 })
          }

          await proxy('https://upstream.example/path', {
            method: 'POST',
            body: 'payload',
            headers: {
              Expect: '100-continue',
              Connection: 'keep-alive, x-hop',
              'Transfer-Encoding': 'chunked',
              'Keep-Alive': 'timeout=5',
              'Accept-Encoding': 'gzip',
              'X-Custom': 'keep-me',
            },
            customFetch,
          })

          if (!captured) throw new Error('customFetch was not invoked')
          for (const forbidden of ['expect', 'connection', 'transfer-encoding', 'keep-alive', 'accept-encoding']) {
            if (captured.headers.get(forbidden) !== null) {
              throw new Error(\`Header "\${forbidden}" was not stripped: \${captured.headers.get(forbidden)}\`)
            }
          }
          if (captured.headers.get('x-custom') !== 'keep-me') {
            throw new Error(\`Custom header was lost: \${captured.headers.get('x-custom')}\`)
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
  ],
}
