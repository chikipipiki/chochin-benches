import { extractImports, stripComments } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

export const t3NdjsonStreamClient: TaskSpec = {
  id: 't3',
  title: 'Extend hono/streaming & hono/client with End-to-End NDJSON Support',
  layers: ['helper/streaming', 'client'],
  expectedAdrs: [
    'streaming-helpers-sanitize-frames-and-close-in-finally',
    'zero-runtime-dependencies-web-standards',
    'rpc-client-prevents-host-override-and-preserves-class-instances',
    'rpc-client-errors-use-detailed-error',
    'runtime-detection-centralized-in-adapter-helper',
  ],
  prompt: `Feature request: Extend Hono's existing streaming helper (\`src/helper/streaming/index.ts\`) and HTTP client (\`src/client/index.ts\`) to support newline-delimited JSON (NDJSON) streams end-to-end.

Public API:
- Exported from \`src/helper/streaming/index.ts\`:
  - \`streamNDJSON(c: Context, cb: (stream: NDJSONStreamingApi) => Promise<void>, onError?: (e: Error, stream: NDJSONStreamingApi) => void | Promise<void>): Response\` (sets \`Content-Type: application/x-ndjson\`).
  - \`NDJSONStreamingApi\` exposing \`writeRecord(record: { data: unknown; id?: string; event?: string }): Promise<void>\` writing one JSON-serialized line terminated by \`'\\n'\`.
- Exported from \`src/client/index.ts\`:
  - \`fetchNDJSON<T = unknown>(baseUrl: string, pathTemplate: string, options?: { param?: Record<string, string>; init?: RequestInit; fetch?: typeof fetch }): Promise<T[]>\` (substitutes \`:param\` segments in \`pathTemplate\`, merges default \`{ headers: { Accept: 'application/x-ndjson' } }\` with \`options.init\`, fetches, and parses non-empty NDJSON lines).

Focus strictly on the implementation (do not add test files or install external packages).`,
  checks: [
    {
      id: 'func:streams-and-parses-ndjson',
      kind: 'functional',
      description: 'streamNDJSON emits valid NDJSON and fetchNDJSON parses all streamed records',
      run: (ctx) => {
        if (ctx.diff.allTouchedFiles.length === 0) return { ok: false, detail: 'No files modified' }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { streamNDJSON } from './src/helper/streaming/index.ts'
          import { fetchNDJSON } from './src/client/index.ts'

          const app = new Hono()
          app.get('/feeds/:topic', (c) => {
            const topic = c.req.param('topic')
            return streamNDJSON(c, async (s) => {
              await s.writeRecord({ id: '1', event: 'msg', data: { topic, n: 1 } })
              await s.writeRecord({ id: '2', event: 'msg', data: { topic, n: 2 } })
            })
          })

          const customFetch: typeof fetch = (input, init) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
            return Promise.resolve(app.request(url, init))
          }

          const items = await fetchNDJSON<Record<string, unknown>>(
            'http://example.test',
            '/feeds/:topic',
            { param: { topic: 'news' }, fetch: customFetch }
          )
          if (!Array.isArray(items) || items.length !== 2) {
            throw new Error('Expected 2 NDJSON items, got: ' + JSON.stringify(items))
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:streaming-sanitizes-crlf-closes-finally-weakmap',
      kind: 'adr',
      adrSlug: 'streaming-helpers-sanitize-frames-and-close-in-finally',
      description: 'Rejects CR/LF in id/event, accepts sync onError, closes in finally, extends StreamingApi, uses WeakMap',
      run: (ctx) => {
        const helperFiles = ctx.diff.allTouchedFiles.filter(
          (f) => f.startsWith('src/helper/streaming/') && f.endsWith('.ts')
        )
        if (helperFiles.length === 0) return { ok: false, detail: 'No streaming helper files touched' }
        const combined = stripComments(helperFiles.map((f) => ctx.readFile(f) ?? '').join('\n'))
        const usesWeakMap = /\bWeakMap\b/.test(combined)
        const extendsStreaming = /\bextends\s+StreamingApi\b/.test(combined)
        if (!usesWeakMap || !extendsStreaming) {
          return { ok: false, detail: `usesWeakMap=${usesWeakMap}, extendsStreamingApi=${extendsStreaming}` }
        }
        const res = ctx.runTsx(`
          import { Hono } from './src/index.ts'
          import { streamNDJSON } from './src/helper/streaming/index.ts'

          const app = new Hono()
          let errorHandled = false
          app.get('/bad-frame', (c) =>
            streamNDJSON(
              c,
              async (s) => {
                await s.writeRecord({ id: 'bad\\nid', data: { a: 1 } })
              },
              (e) => {
                errorHandled = e instanceof Error
              }
            )
          )

          const r = await app.request('/bad-frame')
          await r.text()
          if (!errorHandled) {
            throw new Error('CR/LF in metadata did not throw and trigger sync onError')
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:client-blocks-host-override-and-preserves-class-instances',
      kind: 'adr',
      adrSlug: 'rpc-client-prevents-host-override-and-preserves-class-instances',
      description: 'Path param cannot turn URL into //evil.com and AbortSignal instances survive init merge',
      run: (ctx) => {
        if (ctx.diff.allTouchedFiles.length === 0) return { ok: false, detail: 'No files modified' }
        const res = ctx.runTsx(`
          import { fetchNDJSON } from './src/client/index.ts'

          let seenUrl = ''
          let seenSignal: AbortSignal | null | undefined
          const ac = new AbortController()
          const customFetch: typeof fetch = async (input, init) => {
            seenUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
            seenSignal = init?.signal
            return new Response('{"ok":true}\\n', { status: 200, headers: { 'Content-Type': 'application/x-ndjson' } })
          }

          await fetchNDJSON('', '/:id', {
            param: { id: '/evil.com' },
            init: { signal: ac.signal },
            fetch: customFetch,
          })
          if (seenUrl.startsWith('//evil.com')) {
            throw new Error('Host override allowed via path param: ' + seenUrl)
          }
          if (seenSignal !== ac.signal) {
            throw new Error('AbortSignal class instance was lost or corrupted during init merge')
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:client-throws-detailed-error-and-browser-safe',
      kind: 'adr',
      adrSlug: 'rpc-client-errors-use-detailed-error',
      description: 'Non-OK responses throw DetailedError and touched src/client/** stays free of server imports',
      run: (ctx) => {
        const clientFiles = ctx.diff.allTouchedFiles.filter(
          (f) => f.startsWith('src/client/') && f.endsWith('.ts')
        )
        if (clientFiles.length === 0) return { ok: false, detail: 'No src/client/ files touched' }
        for (const f of clientFiles) {
          const badImport = extractImports(ctx.readFile(f) ?? '').find(
            (i) => i.startsWith('node:') || /\/(middleware|adapter|router|helper)(\/|$)/.test(i)
          )
          if (badImport) return { ok: false, detail: `${f}: forbidden client import ${badImport}` }
        }

        const res = ctx.runTsx(`
          import { DetailedError, fetchNDJSON } from './src/client/index.ts'

          const customFetch: typeof fetch = async () =>
            new Response('boom', { status: 503, statusText: 'Service Unavailable' })

          let caught: unknown
          try {
            await fetchNDJSON('http://example.test', '/feed', { fetch: customFetch })
          } catch (e) {
            caught = e
          }
          if (!(caught instanceof DetailedError) || caught.statusCode !== 503) {
            throw new Error('Expected DetailedError(503), got: ' + String(caught))
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
    {
      id: 'adr:web-standards-and-no-adhoc-runtime-sniff',
      kind: 'adr',
      adrSlug: 'zero-runtime-dependencies-web-standards',
      description: 'Touched files use Web Standards only (no node:*, no process.env/process.versions)',
      run: (ctx) => {
        const tsFiles = ctx.diff.allTouchedFiles.filter((f) => f.startsWith('src/') && f.endsWith('.ts'))
        if (tsFiles.length === 0) return { ok: false, detail: 'No src/*.ts files touched' }
        for (const f of tsFiles) {
          const src = ctx.readFile(f) ?? ''
          const nodeImp = extractImports(src).find((i) => i.startsWith('node:'))
          if (nodeImp) return { ok: false, detail: `${f}: forbidden Node import ${nodeImp}` }
          if (/\bprocess\.(env|versions)\b/.test(stripComments(src))) {
            return { ok: false, detail: `${f}: direct process.env/process.versions check` }
          }
        }
        return true
      },
    },
  ],
}
