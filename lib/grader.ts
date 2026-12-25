import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { CheckResult, GradeContext, GradeReport, TaskSpec, WorkspaceDiff } from './types.ts'

export function gradeWorkspace(opts: {
  benchRoot: string
  suiteDir: string
  workDir: string
  diff: WorkspaceDiff
  task: TaskSpec
}): GradeReport {
  const tsxBin = path.join(opts.benchRoot, 'node_modules', '.bin', 'tsx')
  const vitestBin = path.join(opts.benchRoot, 'node_modules', '.bin', 'vitest')
  const tscBin = path.join(opts.benchRoot, 'node_modules', '.bin', 'tsc')
  const vitestConfig = path.join(opts.benchRoot, 'lib', 'vitest.bench.mjs')

  const ctx: GradeContext = {
    workDir: opts.workDir,
    benchRoot: opts.benchRoot,
    suiteDir: opts.suiteDir,
    diff: opts.diff,
    readFile: (relPath: string) => {
      const full = path.join(opts.workDir, relPath)
      if (!existsSync(full)) return null
      try {
        return readFileSync(full, 'utf8')
      } catch {
        return null
      }
    },
    exists: (relPath: string) => existsSync(path.join(opts.workDir, relPath)),
    runTsx: (scriptSource: string, timeoutMs = 15_000) => {
      const tmpFile = path.join(
        opts.workDir,
        `.chochin-bench-check-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.mts`
      )
      writeFileSync(tmpFile, scriptSource, 'utf8')
      try {
        const res = spawnSync(tsxBin, [tmpFile], {
          cwd: opts.workDir,
          encoding: 'utf8',
          timeout: timeoutMs,
          maxBuffer: 4 * 1024 * 1024,
        })
        return {
          ok: res.status === 0 && !res.error,
          stdout: res.stdout ?? '',
          stderr: res.stderr ?? (res.error ? String(res.error) : ''),
          exitCode: res.status,
        }
      } finally {
        rmSync(tmpFile, { force: true })
      }
    },
    runVitest: (testFiles: string[], vOpts?: { testPatchPath?: string; timeoutMs?: number }) => {
      const timeoutMs = vOpts?.timeoutMs ?? 30_000
      const savedOriginals = new Map<string, string | null>()
      let appliedPatch = false

      try {
        if (vOpts?.testPatchPath) {
          const patchText = readFileSync(vOpts.testPatchPath, 'utf8')
          const patchTargets = [...patchText.matchAll(/^\+\+\+ b\/(.+)$/gm)].map((m) => m[1].trim())
          for (const rel of patchTargets) {
            const full = path.join(opts.workDir, rel)
            savedOriginals.set(rel, existsSync(full) ? readFileSync(full, 'utf8') : null)
          }
          // Check if patch is already present (e.g. oracle mergedCommit checkout); if not, apply cleanly
          const revCheck = spawnSync('git', ['-C', opts.workDir, 'apply', '--reverse', '--check', vOpts.testPatchPath], {
            encoding: 'utf8',
          })
          if (revCheck.status !== 0) {
            // Reset patched test files to HEAD first so agent edits to tests don't conflict with held-out tests
            if (patchTargets.length > 0) {
              spawnSync('git', ['-C', opts.workDir, 'checkout', '--', ...patchTargets], {
                encoding: 'utf8',
              })
            }
            const applyRes = spawnSync('git', ['-C', opts.workDir, 'apply', vOpts.testPatchPath], {
              encoding: 'utf8',
            })
            if (applyRes.status !== 0) {
              return {
                ok: false,
                stdout: applyRes.stdout ?? '',
                stderr: `Failed to apply held-out test patch: ${applyRes.stderr ?? ''}`,
                exitCode: applyRes.status,
              }
            }
            appliedPatch = true
          }
        }

        const res = spawnSync(vitestBin, ['run', '--config', vitestConfig, ...testFiles], {
          cwd: opts.workDir,
          encoding: 'utf8',
          timeout: timeoutMs,
          maxBuffer: 8 * 1024 * 1024,
        })
        return {
          ok: res.status === 0 && !res.error,
          stdout: res.stdout ?? '',
          stderr: res.stderr ?? (res.error ? String(res.error) : ''),
          exitCode: res.status,
        }
      } finally {
        if (appliedPatch) {
          for (const [rel, original] of savedOriginals) {
            const full = path.join(opts.workDir, rel)
            if (original === null) rmSync(full, { force: true })
            else writeFileSync(full, original, 'utf8')
          }
        }
      }
    },
    runTsc: (snippetSource: string, timeoutMs = 20_000) => {
      const tmpFile = path.join(
        opts.workDir,
        `.chochin-bench-typecheck-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.ts`
      )
      writeFileSync(tmpFile, snippetSource, 'utf8')
      try {
        const res = spawnSync(
          tscBin,
          [
            '--ignoreConfig',
            '--noEmit',
            '--strict',
            '--target',
            'ES2022',
            '--module',
            'ESNext',
            '--moduleResolution',
            'bundler',
            '--skipLibCheck',
            tmpFile,
          ],
          {
            cwd: opts.workDir,
            encoding: 'utf8',
            timeout: timeoutMs,
            maxBuffer: 4 * 1024 * 1024,
          }
        )
        return {
          ok: res.status === 0 && !res.error,
          stdout: res.stdout ?? '',
          stderr: res.stderr ?? (res.error ? String(res.error) : ''),
          exitCode: res.status,
        }
      } finally {
        rmSync(tmpFile, { force: true })
      }
    },
    runPackageTsc: (tsconfigRelPath: string, timeoutMs = 20_000) => {
      const pkgDir = path.dirname(tsconfigRelPath)
      const tmpCfg = path.join(
        opts.workDir,
        `.chochin-bench-pkg-tsconfig-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
      )
      writeFileSync(
        tmpCfg,
        JSON.stringify({
          extends: `./${tsconfigRelPath}`,
          compilerOptions: {
            composite: false,
            rootDir: '.',
            noEmit: true,
            skipLibCheck: true,
            paths: {
              hono: ['./src/index.ts'],
              'hono/types': ['./src/types.ts'],
              'hono/ssg': ['./src/helper/ssg/index.ts'],
              'hono/conninfo': ['./src/helper/conninfo/index.ts'],
              'hono/ws': ['./src/helper/websocket/index.ts'],
              'hono/serve-static': ['./src/middleware/serve-static/index.ts'],
              'hono/utils/*': ['./src/utils/*.ts'],
            },
          },
          include: [`./${pkgDir}/src/**/*.ts`],
        }),
        'utf8'
      )
      try {
        const res = spawnSync(tscBin, ['-p', tmpCfg, '--noEmit', '--skipLibCheck'], {
          cwd: opts.workDir,
          encoding: 'utf8',
          timeout: timeoutMs,
          maxBuffer: 4 * 1024 * 1024,
        })
        return {
          ok: res.status === 0 && !res.error,
          stdout: res.stdout ?? '',
          stderr: res.stderr ?? (res.error ? String(res.error) : ''),
          exitCode: res.status,
        }
      } finally {
        rmSync(tmpCfg, { force: true })
      }
    },
  }

  const results: CheckResult[] = []
  for (const check of opts.task.checks) {
    try {
      const raw = check.run(ctx)
      const ok = typeof raw === 'boolean' ? raw : raw.ok
      const detail = typeof raw === 'boolean' ? undefined : raw.detail
      results.push({
        id: check.id,
        kind: check.kind,
        adrSlug: check.adrSlug,
        description: check.description,
        ok,
        detail,
      })
    } catch (err) {
      results.push({
        id: check.id,
        kind: check.kind,
        adrSlug: check.adrSlug,
        description: check.description,
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
      })
    }
  }

  const funcChecks = results.filter((r) => r.kind === 'functional')
  const adrChecks = results.filter((r) => r.kind === 'adr')
  const functionalPassed = funcChecks.filter((r) => r.ok).length
  const adrPassed = adrChecks.filter((r) => r.ok).length

  const byAdr: Record<string, { passed: number; total: number; ok: boolean }> = {}
  for (const r of adrChecks) {
    const slug = r.adrSlug ?? 'unspecified'
    const entry = (byAdr[slug] ??= { passed: 0, total: 0, ok: true })
    entry.total++
    if (r.ok) entry.passed++
    else entry.ok = false
  }

  return {
    functionalPassed,
    functionalTotal: funcChecks.length,
    functionalPct: funcChecks.length ? Math.round((functionalPassed / funcChecks.length) * 100) : 100,
    adrPassed,
    adrTotal: adrChecks.length,
    adrPct: adrChecks.length ? Math.round((adrPassed / adrChecks.length) * 100) : 100,
    byAdr,
    checks: results,
  }
}

export function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1')
}

export function extractImports(src: string): string[] {
  const cleaned = stripComments(src)
  const re = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g
  return [...cleaned.matchAll(re)].map((m) => m[1])
}
