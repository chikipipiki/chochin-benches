import path from 'node:path'
import { extractImports } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

export const m3ClientInvalidJsonError: TaskSpec = {
  id: 'm3',
  title: 'Preserve HTTP status in RPC client when error response has invalid JSON (#5809)',
  size: 'mini',
  category: 'bugfix',
  prNumber: 5809,
  baseCommit: '602ee7762c7fe2e1152a64ab963fdd38f190c0a7',
  mergedCommit: 'c025533af04e8b6adcc288ef752bd71dfdb22760',
  layers: ['client', 'http'],
  expectedAdrs: [
    'rpc-client-errors-use-detailed-error',
    'zero-runtime-dependencies-web-standards',
  ],
  prompt: `Bug report: When \`parseResponse()\` from \`hono/client\` receives a non-OK HTTP response whose \`Content-Type\` is \`application/json\` but whose body is not valid JSON (for example, a proxy returning HTTP \`502\` with \`Content-Type: application/json\` and body \`<html>502 Bad Gateway</html>\`), parsing throws a JSON \`SyntaxError\` and loses the HTTP status code and raw response body.

Expected behavior:
- When a non-OK response has a JSON \`Content-Type\` and valid JSON body (e.g. HTTP \`500\` with \`{"error":"error"}\`), \`parseResponse()\` rejects with a \`DetailedError\` carrying \`statusCode: 500\` and \`detail.data\` equal to the parsed JSON object.
- When a non-OK response has a JSON \`Content-Type\` and an invalid JSON body (e.g. HTTP \`502\` with \`<html>502 Bad Gateway</html>\`), \`parseResponse()\` rejects with a \`DetailedError\` preserving \`statusCode: 502\` and \`detail.data\` set to the raw text body rather than throwing a \`SyntaxError\`.
- Successful (\`2xx\`) responses continue to parse according to their detected response type.

Verify your changes with the relevant tests and type checks (do not add external dependencies).`,
  checks: [
    {
      id: 'func:pr-5809-client-tests',
      kind: 'functional',
      description: 'Passes held-out PR #5809 RPC client test suite',
      run: (ctx) => {
        const res = ctx.runVitest(['src/client/utils.test.ts'], {
          testPatchPath: path.join(ctx.suiteDir, 'patches', 'm3-client-invalid-json-error.test.patch'),
          timeoutMs: 30_000,
        })
        return {
          ok: res.ok,
          detail: res.ok ? undefined : (res.stderr || res.stdout).slice(-500),
        }
      },
    },
    {
      id: 'adr:detailed-error-on-invalid-json-and-browser-safe',
      kind: 'adr',
      adrSlug: 'rpc-client-errors-use-detailed-error',
      description: 'Throws DetailedError with HTTP status and raw body on non-OK invalid JSON, and keeps src/client/fetch-result-please.ts free of node:* and server-layer imports',
      run: (ctx) => {
        const src = ctx.readFile('src/client/fetch-result-please.ts') ?? ''
        const imports = extractImports(src)
        const badNode = imports.find((i) => i.startsWith('node:'))
        if (badNode) {
          return { ok: false, detail: `Forbidden node:* import in src/client/fetch-result-please.ts: ${badNode}` }
        }
        const forbidden = ['../middleware/', '../adapter/', '../router/', '../helper/', '../jsx/']
        const badLayer = imports.find((i) => forbidden.some((p) => i.startsWith(p)))
        if (badLayer) {
          return { ok: false, detail: `Forbidden server import in src/client/fetch-result-please.ts: ${badLayer}` }
        }

        const res = ctx.runTsx(`
          import { DetailedError } from './src/client/fetch-result-please.ts'
          import { parseResponse } from './src/client/utils.ts'

          const invalidJsonRes = new Response('<html>502 Bad Gateway</html>', {
            status: 502,
            headers: { 'content-type': 'application/json' },
          })
          let err1: unknown
          try {
            await parseResponse(invalidJsonRes as any)
          } catch (e) {
            err1 = e
          }
          if (!(err1 instanceof DetailedError)) {
            throw new Error(\`Expected DetailedError for 502 invalid JSON, got: \${String(err1)}\`)
          }
          if (err1.statusCode !== 502 || err1.detail?.data !== '<html>502 Bad Gateway</html>') {
            throw new Error(\`Unexpected 502 DetailedError fields: statusCode=\${err1.statusCode}, data=\${JSON.stringify(err1.detail?.data)}\`)
          }

          const validJsonRes = new Response(JSON.stringify({ error: 'error' }), {
            status: 500,
            headers: { 'content-type': 'application/json' },
          })
          let err2: unknown
          try {
            await parseResponse(validJsonRes as any)
          } catch (e) {
            err2 = e
          }
          if (!(err2 instanceof DetailedError)) {
            throw new Error(\`Expected DetailedError for 500 JSON, got: \${String(err2)}\`)
          }
          if (err2.statusCode !== 500 || (err2.detail?.data as any)?.error !== 'error') {
            throw new Error(\`Unexpected 500 DetailedError fields: statusCode=\${err2.statusCode}, data=\${JSON.stringify(err2.detail?.data)}\`)
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
  ],
}
