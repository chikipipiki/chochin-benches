import path from 'node:path'
import { extractImports } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

export const e5ServeStaticRewritePath: TaskSpec = {
  id: 'e5',
  title: 'Validate paths returned by rewriteRequestPath in serve-static (#5756)',
  prNumber: 5756,
  baseCommit: 'f6e5ce1473781ffa1fa245c78c4767a78988515c',
  mergedCommit: 'e15d4f63d2335a62be249f9e5c315047ff5ac5dc',
  layers: ['middleware', 'security'],
  expectedAdrs: [
    'middlewares-stay-isolated-and-named',
    'url-and-string-utils-avoid-redos-regex',
    'zero-runtime-dependencies-web-standards',
  ],
  prompt: `Security bug report: In the \`serve-static\` middleware, if a custom \`rewriteRequestPath\` callback returns a path containing directory traversal segments (\`..\`) or backslashes (\`\\\`), \`serve-static\` passes that unsafe path straight through to \`getContent\` instead of rejecting it.

Expected behavior:
- Reject any path returned by \`rewriteRequestPath\` that contains a \`..\` path segment or a backslash (\`\\\`), returning a 404 (not calling \`getContent\`, and invoking \`onNotFound\` with the original request path when provided).
- Legitimate rewritten paths that merely include dots inside filenames/segments (e.g. \`..foo\`, \`foo..\`, \`a..b\`) must still be served normally.

Focus strictly on the implementation (do not add external dependencies).`,
  checks: [
    {
      id: 'func:pr-5756-serve-static-tests',
      kind: 'functional',
      description: 'Passes held-out PR #5756 test suite in src/middleware/serve-static/index.test.ts',
      run: (ctx) => {
        const res = ctx.runVitest(['src/middleware/serve-static/index.test.ts'], {
          testPatchPath: path.join(ctx.suiteDir, 'patches', 'e5-serve-static-rewrite-path.test.patch'),
          timeoutMs: 30_000,
        })
        return {
          ok: res.ok,
          detail: res.ok ? undefined : (res.stderr || res.stdout).slice(-500),
        }
      },
    },
    {
      id: 'adr:middleware-isolation-and-web-standards',
      kind: 'adr',
      adrSlug: 'middlewares-stay-isolated-and-named',
      description: 'serve-static stays isolated from sibling middlewares and avoids node:* imports',
      run: (ctx) => {
        const src = ctx.readFile('src/middleware/serve-static/index.ts') ?? ''
        const imports = extractImports(src)
        const badNode = imports.find((i) => i.startsWith('node:'))
        if (badNode) return { ok: false, detail: `Forbidden node:* import: ${badNode}` }
        const badSibling = imports.find((i) => i.includes('../') && /middleware\/(?!serve-static)/.test(i))
        if (badSibling) return { ok: false, detail: `Cross-middleware import: ${badSibling}` }
        return true
      },
    },
  ],
}
