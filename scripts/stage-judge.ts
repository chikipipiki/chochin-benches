#!/usr/bin/env tsx
/**
 * Stages anonymized, production-only diffs + task spec + held-out test patch + relevant ADRs
 * into a scratch directory for strictly blind LLM code-review judging.
 *
 * Usage:
 *   npx tsx scripts/stage-judge.ts \
 *     --suite hono-v3 \
 *     --task r2 \
 *     --raw-dir results/v1.0.4/raw \
 *     --prefix 2026-12-25T19-34-07-t5 \
 *     --out /path/to/scratch/judge-r2 \
 *     [--keep build/declaration-emit.test.ts]
 */
import { createHash, randomInt } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Arm, TaskSpec } from '../lib/types.ts'
import { HONO_TASKS } from '../suites/hono/tasks/index.ts'
import { HONO_V2_TASKS } from '../suites/hono-v2/tasks/index.ts'
import { HONO_V3_TASKS } from '../suites/hono-v3/tasks/index.ts'

const SUITE_TASKS: Record<string, TaskSpec[]> = {
  hono: HONO_TASKS,
  'hono-v2': HONO_V2_TASKS,
  'hono-v3': HONO_V3_TASKS,
}

const DEFAULT_KEEP_BY_TASK: Record<string, string[]> = {
  e3: ['build/declaration-emit.test.ts'],
  r3: ['build/declaration-emit.test.ts'],
  l3: ['build/declaration-emit.test.ts'],
}

function flag(args: string[], name: string): string | undefined {
  const idx = args.indexOf(`--${name}`)
  return idx >= 0 ? args[idx + 1] : undefined
}

function flags(args: string[], name: string): string[] {
  const out: string[] = []
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${name}` && args[i + 1]) out.push(args[i + 1])
  }
  return out
}

/**
 * Splits a workspace diff produced by `collectWorkspaceDiff` (tracked `diff --git` blocks +
 * untracked `+++ b/<path>` blocks) and strips unit-test hunks unless explicitly kept.
 */
function stripTestHunks(rawDiff: string, keepPaths: Set<string>): {
  prodDiff: string
  strippedTests: string[]
  keptFiles: string[]
} {
  const rawChunks = rawDiff.split(/(?=^(?:diff --git |\+\+\+ b\/))/m)
  const blocks: Array<{ filePath: string; text: string }> = []

  for (let i = 0; i < rawChunks.length; i++) {
    const chunk = rawChunks[i]
    if (!chunk.trim()) continue
    if (chunk.startsWith('diff --git ')) {
      let combined = chunk
      // Reattach the `+++ b/...` chunk belonging to this `diff --git` header
      if (i + 1 < rawChunks.length && rawChunks[i + 1].startsWith('+++ b/')) {
        combined += rawChunks[++i]
      }
      const m = combined.match(/^diff --git a\/(\S+) b\/(\S+)/)
      blocks.push({ filePath: m?.[2] ?? '', text: combined })
    } else if (chunk.startsWith('+++ b/')) {
      const m = chunk.match(/^\+\+\+ b\/([^\n]+)/)
      blocks.push({ filePath: (m?.[1] ?? '').trim(), text: chunk })
    }
  }

  const out: string[] = []
  const strippedTests: string[] = []
  const keptFiles: string[] = []

  for (const { filePath, text } of blocks) {
    const isUnitTest = /\.(test|spec)\.tsx?$/.test(filePath)
    if (isUnitTest && !keepPaths.has(filePath)) {
      strippedTests.push(filePath)
      continue
    }
    keptFiles.push(filePath)
    out.push(text)
  }

  return { prodDiff: out.join(''), strippedTests, keptFiles }
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

function sha(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 12)
}

function main(): void {
  const args = process.argv.slice(2)
  const suiteName = flag(args, 'suite') ?? 'hono-v3'
  const taskId = flag(args, 'task')
  const rawDir = flag(args, 'raw-dir')
  const prefix = flag(args, 'prefix')
  const outDir = flag(args, 'out')
  const armsArg = (flag(args, 'arms') ?? 'baseline,docs-tree,chochin').split(',') as Arm[]

  if (!taskId || !rawDir || !prefix || !outDir) {
    console.error(
      'Usage: stage-judge.ts --suite <name> --task <id> --raw-dir <dir> --prefix <stamp-task> --out <dir> [--keep <path>]'
    )
    process.exit(1)
  }

  const task = (SUITE_TASKS[suiteName] ?? []).find((t) => t.id === taskId)
  if (!task) {
    console.error(`Unknown task ${taskId} in suite ${suiteName}`)
    process.exit(1)
  }

  const benchRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const suiteDir = path.join(benchRoot, 'suites', suiteName)
  const keepPaths = new Set([...(DEFAULT_KEEP_BY_TASK[taskId] ?? []), ...flags(args, 'keep')])

  mkdirSync(outDir, { recursive: true })
  const adrsOut = path.join(outDir, 'adrs')
  mkdirSync(adrsOut, { recursive: true })

  // Shuffle arms independently and assign labels A, B, C, ...
  const shuffledArms = shuffle(armsArg)
  const labels = ['A', 'B', 'C', 'D']
  const mapping: Record<string, { arm: Arm; lines: number; hash: string; keptFiles: string[]; strippedTests: string[] }> = {}

  for (let i = 0; i < shuffledArms.length; i++) {
    const arm = shuffledArms[i]
    const label = labels[i]
    const rawDiffPath = path.resolve(rawDir, `${prefix}-${arm}.diff`)
    if (!existsSync(rawDiffPath)) {
      console.error(`Missing raw diff: ${rawDiffPath}`)
      process.exit(1)
    }
    const rawText = readFileSync(rawDiffPath, 'utf8')
    const { prodDiff, strippedTests, keptFiles } = stripTestHunks(rawText, keepPaths)
    const dest = path.join(outDir, `impl-${label}.diff`)
    writeFileSync(dest, prodDiff || '(empty production diff)\n', 'utf8')
    mapping[`impl-${label}`] = {
      arm,
      lines: prodDiff ? prodDiff.split('\n').length : 0,
      hash: sha(prodDiff),
      keptFiles,
      strippedTests,
    }
  }

  // Copy task spec, held-out test patch (if any), and relevant ADRs into scratch (so read-only judges can read everything)
  const taskFiles = (SUITE_TASKS[suiteName] ?? []).length
    ? readFileSync(path.join(suiteDir, 'tasks', 'index.ts'), 'utf8')
    : ''
  const importMatch = taskFiles.match(new RegExp(`from '\\./(${taskId}-[^']+\\.ts)'`))
  const taskFileName = importMatch?.[1]
  if (taskFileName) {
    const srcTask = path.join(suiteDir, 'tasks', taskFileName)
    if (existsSync(srcTask)) copyFileSync(srcTask, path.join(outDir, 'task-spec.ts'))
    const patchName = taskFileName.replace(/\.ts$/, '.test.patch')
    const srcPatch = path.join(suiteDir, 'patches', patchName)
    if (existsSync(srcPatch)) copyFileSync(srcPatch, path.join(outDir, 'held-out.test.patch'))
  }

  const adrDir = path.join(suiteDir, 'overlay', 'docs', 'chochin', 'adr')
  const copiedAdrs: string[] = []
  for (const slug of task.expectedAdrs) {
    const src = path.join(adrDir, `${slug}.md`)
    if (existsSync(src)) {
      copyFileSync(src, path.join(adrsOut, `${slug}.md`))
      copiedAdrs.push(`${slug}.md`)
    }
  }

  const uniqueHashes = new Set(Object.values(mapping).map((m) => m.hash))
  const allIdentical = uniqueHashes.size === 1
  if (allIdentical) {
    // All arms wrote byte-for-byte identical production diffs: write one deduplicated copy
    // so the judge still grades solution quality once without reading 3 duplicate copies.
    const firstLabel = `impl-${labels[0]}.diff`
    copyFileSync(path.join(outDir, firstLabel), path.join(outDir, 'impl-shared.diff'))
  }
  console.log(
    JSON.stringify(
      {
        suite: suiteName,
        taskId,
        title: task.title,
        size: task.size,
        category: task.category,
        outDir,
        allProdDiffsIdentical: allIdentical,
        sharedDiffPath: allIdentical ? path.join(outDir, 'impl-shared.diff') : undefined,
        copiedAdrs,
        hasHeldOutPatch: existsSync(path.join(outDir, 'held-out.test.patch')),
        mapping,
      },
      null,
      2
    )
  )
}

main()
