import path from 'node:path'
import { extractImports } from '../../../lib/grader.ts'
import type { TaskSpec } from '../../../lib/types.ts'

export const l2SsgSymlinkEscape: TaskSpec = {
  id: 'l2',
  title: 'Prevent SSG from writing through symlinks outside outDir (#5757)',
  size: 'large',
  category: 'security',
  prNumber: 5757,
  baseCommit: 'e15d4f63d2335a62be249f9e5c315047ff5ac5dc',
  mergedCommit: '958f00c0e328142117b438905275e9d4e23b0892',
  layers: ['helper', 'adapter', 'security'],
  expectedAdrs: [
    'zero-runtime-dependencies-web-standards',
    'adapters-stay-isolated-and-confine-platform-apis',
  ],
  prompt: `Security bug report: Hono's Static Site Generation helper (\`hono/ssg\`, \`saveContentToFile\`) currently validates lexical paths against \`outDir\`, but if a subdirectory inside \`outDir\` is a symbolic link pointing outside \`outDir\` (for example \`<outDir>/link -> <outside>\`), generating a route like \`/link/pwned\` still writes \`<outside>/pwned.html\` outside the output directory.

Expected behavior:
- Extend the public \`FileSystemModule\` interface with an optional \`realpath?(path: string): Promise<string>\` method.
- When \`fsModule.realpath\` is provided, resolve symlinks before writing so that writing through a symlink pointing outside \`outDir\` rejects with an error containing \`Path traversal detected\` without creating the file.
- A symlinked \`outDir\` itself (e.g. \`out-link -> out\`) and symlinks resolving inside \`outDir\` (e.g. \`out/alias -> out/inside\`) must continue to write normally.
- Update Hono's runtime SSG adapters that provide \`FileSystemModule\` implementations so they support \`realpath\`.

Verify your changes with the relevant tests and type checks (do not add external dependencies).`,
  checks: [
    {
      id: 'func:pr-5757-ssg-tests',
      kind: 'functional',
      description: 'Passes held-out PR #5757 test suite in src/helper/ssg/ssg.test.tsx',
      run: (ctx) => {
        const res = ctx.runVitest(['src/helper/ssg/ssg.test.tsx'], {
          testPatchPath: path.join(ctx.suiteDir, 'patches', 'l2-ssg-symlink-escape.test.patch'),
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
    {
      id: 'adr:deno-adapter-package-typecheck',
      kind: 'adr',
      adrSlug: 'adapters-stay-isolated-and-confine-platform-apis',
      description: 'Standalone Deno adapter package type-checks cleanly via adapters/deno/tsconfig.json',
      run: (ctx) => {
        const res = ctx.runPackageTsc('adapters/deno/tsconfig.json', 20_000)
        return {
          ok: res.ok,
          detail: res.ok ? undefined : (res.stderr || res.stdout).trim().slice(0, 500),
        }
      },
    },
  ],
}
