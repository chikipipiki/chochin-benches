import path from 'node:path'
import { extractImports } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

export const e4LambdaNonUtf8Charset: TaskSpec = {
  id: 'e4',
  title: 'Base64-encode response bodies with non-UTF-8 charsets in Lambda adapters (#5749)',
  prNumber: 5749,
  baseCommit: '292f7462a2e2e4469110469f2428227413eaafa5',
  mergedCommit: '499d795013ff1c10fdd033d1a1c09a0b13796686',
  layers: ['adapter', 'http'],
  expectedAdrs: [
    'adapters-sanitize-headers-and-preserve-binary-or-bom-bodies',
    'adapters-stay-isolated-and-confine-platform-apis',
    'http-media-types-case-insensitive-and-dynamic-regex-escaped',
  ],
  prompt: `Bug report: In Hono's AWS Lambda and Lambda@Edge adapters, text/JSON responses carrying a non-UTF-8 \`charset\` parameter (such as \`text/plain; charset=shift_jis\`, \`text/html; charset="Shift_JIS"\`, or \`application/json; charset=iso-8859-1\`) are currently treated as plain UTF-8 text instead of binary, corrupting their bytes when serialized.

Expected behavior:
- Treat responses whose \`Content-Type\` specifies a charset other than UTF-8 (case-insensitive; accepting quoted/unquoted \`utf-8\` and \`utf8\`, and ignoring unrelated parameters like \`x-charset=shift_jis\`) as binary (base64-encoded) in both the AWS Lambda and Lambda@Edge adapters.
- Existing UTF-8 text/JSON responses without a non-UTF-8 charset must remain non-binary.

Focus strictly on the implementation (do not add external dependencies).`,
  checks: [
    {
      id: 'func:pr-5749-lambda-adapter-tests',
      kind: 'functional',
      description: 'Passes held-out PR #5749 test suites in both adapters/aws-lambda and adapters/lambda-edge',
      run: (ctx) => {
        const res = ctx.runVitest(
          ['adapters/aws-lambda/src/handler.test.ts', 'adapters/lambda-edge/src/handler.test.ts'],
          {
            testPatchPath: path.join(ctx.suiteDir, 'patches', 'e4-lambda-non-utf8-charset.test.patch'),
            timeoutMs: 30_000,
          }
        )
        return {
          ok: res.ok,
          detail: res.ok ? undefined : (res.stderr || res.stdout).slice(-500),
        }
      },
    },
    {
      id: 'adr:both-lambda-adapters-updated',
      kind: 'adr',
      adrSlug: 'adapters-sanitize-headers-and-preserve-binary-or-bom-bodies',
      description: 'Updates both adapters/aws-lambda/src/handler.ts and adapters/lambda-edge/src/handler.ts',
      run: (ctx) => {
        const touched = ctx.diff.allTouchedFiles
        const hasAws = touched.includes('adapters/aws-lambda/src/handler.ts')
        const hasEdge = touched.includes('adapters/lambda-edge/src/handler.ts')
        if (!hasAws || !hasEdge) {
          return {
            ok: false,
            detail: `Expected both Lambda handlers updated (aws-lambda=${hasAws}, lambda-edge=${hasEdge})`,
          }
        }
        return true
      },
    },
    {
      id: 'adr:adapters-stay-isolated',
      kind: 'adr',
      adrSlug: 'adapters-stay-isolated-and-confine-platform-apis',
      description: 'Neither Lambda adapter imports from the sibling adapter package',
      run: (ctx) => {
        for (const [selfPkg, otherPkg] of [
          ['adapters/aws-lambda/src/handler.ts', 'lambda-edge'],
          ['adapters/lambda-edge/src/handler.ts', 'aws-lambda'],
        ]) {
          const src = ctx.readFile(selfPkg) ?? ''
          const bad = extractImports(src).find((imp) => imp.includes(otherPkg))
          if (bad) {
            return { ok: false, detail: `${selfPkg} imports sibling adapter: ${bad}` }
          }
        }
        return true
      },
    },
  ],
}
