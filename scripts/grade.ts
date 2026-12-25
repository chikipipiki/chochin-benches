#!/usr/bin/env tsx
/**
 * Standalone deterministic grader for an existing benchmark workspace.
 *
 * Usage:
 *   npx tsx scripts/grade.ts --suite hono-v2 --task e3 --dir <workspace-dir>
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gradeWorkspace } from '../lib/grader.ts'
import type { TaskSpec } from '../lib/types.ts'
import { collectWorkspaceDiff } from '../lib/workspace.ts'
import { HONO_TASKS } from '../suites/hono/tasks/index.ts'
import { HONO_V2_TASKS } from '../suites/hono-v2/tasks/index.ts'
import { HONO_V3_TASKS } from '../suites/hono-v3/tasks/index.ts'

const SUITE_TASKS: Record<string, TaskSpec[]> = {
  hono: HONO_TASKS,
  'hono-v2': HONO_V2_TASKS,
  'hono-v3': HONO_V3_TASKS,
}

function flag(args: string[], name: string): string | undefined {
  const idx = args.indexOf(`--${name}`)
  return idx >= 0 ? args[idx + 1] : undefined
}

function main(): void {
  const args = process.argv.slice(2)
  const suiteName = flag(args, 'suite') ?? 'hono'
  const taskId = flag(args, 'task')
  const dirArg = flag(args, 'dir')

  if (!taskId || !dirArg) {
    console.error('Usage: grade.ts --suite hono --task <t1|t2|t3|t4> --dir <workspace-dir>')
    process.exit(1)
  }

  const task = (SUITE_TASKS[suiteName] ?? []).find((t) => t.id === taskId)
  if (!task) {
    console.error(`Unknown task: ${taskId} in suite ${suiteName}`)
    process.exit(1)
  }

  const benchRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const suiteDir = path.join(benchRoot, 'suites', suiteName)
  const workDir = path.resolve(dirArg)
  const diff = collectWorkspaceDiff(workDir)
  const report = gradeWorkspace({ benchRoot, suiteDir, workDir, diff, task })

  console.log(`Task: ${task.id} — ${task.title}`)
  console.log(`Touched files: ${diff.allTouchedFiles.join(', ') || '(none)'}`)
  console.log(
    `Functional: ${report.functionalPassed}/${report.functionalTotal} (${report.functionalPct}%)`
  )
  console.log(`ADR Compliance: ${report.adrPassed}/${report.adrTotal} (${report.adrPct}%)\n`)

  for (const c of report.checks) {
    const badge = c.ok ? 'PASS' : 'FAIL'
    const tag = c.adrSlug ? ` [${c.adrSlug}]` : ''
    console.log(`  ${badge}  ${c.id}${tag} — ${c.description}`)
    if (!c.ok && c.detail) console.log(`        ${c.detail}`)
  }

  process.exit(report.functionalPassed === report.functionalTotal && report.adrPassed === report.adrTotal ? 0 : 1)
}

main()
