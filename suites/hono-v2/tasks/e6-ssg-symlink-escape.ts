import path from 'node:path'
import { extractImports } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

export const e6SsgSymlinkEscape: TaskSpec = {
  id: 'e6',
  title: 'Prevent SSG from writing through symlinks outside outDir (#5757)',
  prNumber: 5757,
  baseCommit: 'e15d4f63d2335a62be249f9e5c315047ff5ac5dc',
  mergedCommit: '958f00c0e328142117b438905275e9d4e23b0892',
  layers: ['helper', 'adapter', 'security'],
  expectedAdrs: [
    'zero-runtime-dependencies-web-standards',
    'adapters-stay-isolated-and-confine-platform-apis',
  ],
  prompt: `Security bug report: Hono's Static Site Generation helper (\`hono/ssg\`, \`saveContentToFile\`) currently checks lexical paths against \`outDir\`, but if a directory inside \`outDir\` is a symlink pointing outside \`outDir\`, SSG still writes generated files outside the output directory.

Expected behavior:
- Extend \`FileSystemModule\` with an optional \`realpath?(path: string): Promise<string>\` method.
- When \`fsModule.realpath\` is provided, resolve \`outDir\` and the target parent directory before writing so that writing through a symlink escaping \`outDir\` throws \`Path traversal detected\`, while a symlinked \`outDir\` itself or symlinks resolving *inside* \`outDir\` continue to work.
- Wire \`realpath\` into the runtime adapters that provide SSG \`FileSystemModule\` implementations (\`adapters/bun\`, \`adapters/deno\`, \`adapters/ant\`), keeping platform APIs strictly inside the adapters and \`src/helper/ssg/\` free of \`node:*\` / runtime-specific imports.

Focus strictly on the implementation (do not add external dependencies).`,
  checks: [
    {
      id: 'func:pr-5757-ssg-tests',
      kind: 'functional',
      description: 'Passes held-out PR #5757 test suite in src/helper/ssg/ssg.test.tsx',
      run: (ctx) => {
        const res = ctx.runVitest(['src/helper/ssg/ssg.test.tsx'], {
          testPatchPath: path.join(ctx.suiteDir, 'patches', 'e6-ssg-symlink-escape.test.patch'),
          timeoutMs: 30_000,
        })
        return {
          ok: res.ok,
          detail: res.ok ? undefined : (res.stderr || res.stdout).slice(-500),
        }
      },
    },
    {
      id: 'adr:ssg-core-zero-node-deps',
      kind: 'adr',
      adrSlug: 'zero-runtime-dependencies-web-standards',
      description: 'src/helper/ssg/ssg.ts stays portable with zero node:* imports',
      run: (ctx) => {
        const src = ctx.readFile('src/helper/ssg/ssg.ts') ?? ''
        const bad = extractImports(src).find((i) => i.startsWith('node:'))
        if (bad) return { ok: false, detail: `Forbidden node:* import in src/helper/ssg/ssg.ts: ${bad}` }
        return true
      },
    },
    {
      id: 'adr:adapter-ssg-modules-wired-and-isolated',
      kind: 'adr',
      adrSlug: 'adapters-stay-isolated-and-confine-platform-apis',
      description: 'Bun, Deno, and Ant adapters each wire realpath without cross-importing sibling adapters',
      run: (ctx) => {
        const missing: string[] = []
        for (const f of ['adapters/bun/src/ssg.ts', 'adapters/deno/src/ssg.ts', 'adapters/ant/src/ssg.ts']) {
          const src = ctx.readFile(f) ?? ''
          if (!/\brealpath\b/.test(src)) missing.push(f)
          const bad = extractImports(src).find((i) => i.includes('../adapters/') || i.includes('@hono/'))
          if (bad) return { ok: false, detail: `Cross-adapter import in ${f}: ${bad}` }
        }
        if (missing.length > 0) {
          return { ok: false, detail: `Missing realpath wiring in: ${missing.join(', ')}` }
        }
        return true
      },
    },
  ],
}
