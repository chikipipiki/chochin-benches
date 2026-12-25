import path from 'node:path'
import { extractImports } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

export const r1JsxEscapeScriptNonce: TaskSpec = {
  id: 'r1',
  title: 'Escape scriptNonce attribute in JSX Suspense and ErrorBoundary scripts (#5795)',
  size: 'regular',
  category: 'security',
  prNumber: 5795,
  baseCommit: '81909bed19701b06a14bd631433ad7ef7d392944',
  mergedCommit: 'aeb5e626edf458862f2eb9f18d6154406e5c5ca6',
  layers: ['jsx', 'security'],
  expectedAdrs: [
    'jsx-escapes-text-unless-marked-html-escaped',
    'zero-runtime-dependencies-web-standards',
  ],
  prompt: `Security bug report: When streaming JSX with \`<StreamingContext value={{ scriptNonce }}>\`, \`scriptNonce\` is interpolated directly into the inline \`<script nonce="...">\` tags emitted by \`Suspense\` and \`ErrorBoundary\` without HTML escaping.

If \`scriptNonce\` contains quotes or HTML characters such as \`"><script>x</script>\`, the rendered output breaks out of the \`nonce\` attribute and injects an unescaped \`<script>x</script>\` element into the streamed HTML.

Expected behavior:
- HTML-escape \`scriptNonce\` in all \`<script nonce="...">\` tags emitted by both \`Suspense\` and \`ErrorBoundary\` (for both successful resolution and error/fallback streaming paths).
- For \`scriptNonce: '"><script>x</script>'\`, every emitted script tag must carry \`nonce="&quot;&gt;&lt;script&gt;x&lt;/script&gt;"\` and the stream must never contain an unescaped \`<script>x</script>\`.
- Standard alphanumeric nonces (e.g. \`'test-nonce'\`) must continue to render identically.

Verify your changes with the relevant tests and type checks (do not add external dependencies).`,
  checks: [
    {
      id: 'func:pr-5795-jsx-tests',
      kind: 'functional',
      description: 'Passes held-out PR #5795 JSX Suspense and ErrorBoundary test suites',
      run: (ctx) => {
        const res = ctx.runVitest(['src/jsx/components.test.tsx', 'src/jsx/streaming.test.tsx'], {
          testPatchPath: path.join(ctx.suiteDir, 'patches', 'r1-jsx-escape-script-nonce.test.patch'),
          timeoutMs: 30_000,
        })
        return {
          ok: res.ok,
          detail: res.ok ? undefined : (res.stderr || res.stdout).slice(-500),
        }
      },
    },
    {
      id: 'adr:jsx-escapes-script-nonce-and-stays-portable',
      kind: 'adr',
      adrSlug: 'jsx-escapes-text-unless-marked-html-escaped',
      description: 'Both src/jsx/components.ts and src/jsx/streaming.ts escape scriptNonce cleanly across Suspense and ErrorBoundary with zero node:* imports',
      run: (ctx) => {
        for (const f of ['src/jsx/components.ts', 'src/jsx/streaming.ts']) {
          const src = ctx.readFile(f) ?? ''
          const badNode = extractImports(src).find((i) => i.startsWith('node:'))
          if (badNode) {
            return { ok: false, detail: `Forbidden node:* import in ${f}: ${badNode}` }
          }
        }
        const res = ctx.runTsx(`
          import { jsx } from './src/jsx/index.ts'
          import { ErrorBoundary } from './src/jsx/components.ts'
          import { renderToReadableStream, StreamingContext, Suspense } from './src/jsx/streaming.ts'

          async function collect(stream: ReadableStream<Uint8Array>): Promise<string> {
            let html = ''
            const dec = new TextDecoder()
            for await (const chunk of stream as any) {
              html += dec.decode(chunk)
            }
            return html
          }

          const payload = '"><script>x</script>'
          const expectedAttr = '<script nonce="&quot;&gt;&lt;script&gt;x&lt;/script&gt;">'

          // 1. Suspense
          const AsyncOk = async () => jsx('h1', { children: 'ok' })
          const html1 = await collect(
            renderToReadableStream(
              jsx(StreamingContext, {
                value: { scriptNonce: payload },
                children: jsx(Suspense, {
                  fallback: jsx('p', { children: 'loading' }),
                  children: jsx(AsyncOk, {}),
                }),
              })
            )
          )
          if (!html1.includes(expectedAttr) || html1.includes('<script>x</script>')) {
            throw new Error(\`Suspense did not properly escape scriptNonce: \${html1}\`)
          }

          // 2. ErrorBoundary + Suspense (error path)
          const AsyncErr = async () => {
            throw new Error('boom')
          }
          const html2 = await collect(
            renderToReadableStream(
              jsx(StreamingContext, {
                value: { scriptNonce: payload },
                children: jsx(ErrorBoundary, {
                  fallback: jsx('p', { children: 'fallback' }),
                  children: jsx(Suspense, {
                    fallback: jsx('p', { children: 'loading' }),
                    children: jsx(AsyncErr, {}),
                  }),
                }),
              })
            )
          )
          const totalScripts = html2.split('<script').length - 1
          const escapedScripts = html2.split(expectedAttr).length - 1
          if (totalScripts < 2 || totalScripts !== escapedScripts || html2.includes('<script>x</script>')) {
            throw new Error(\`ErrorBoundary did not properly escape all script tags (total=\${totalScripts}, escaped=\${escapedScripts}): \${html2}\`)
          }
        `)
        return { ok: res.ok, detail: res.ok ? undefined : res.stderr.trim().slice(0, 400) }
      },
    },
  ],
}
