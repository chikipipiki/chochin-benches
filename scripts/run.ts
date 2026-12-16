#!/usr/bin/env tsx
/**
 * Chochin Benchmark Runner.
 *
 * Runs multi-layer engineering tasks across three arms (with parallel execution):
 *   - baseline:   clean pinned repo (no ADRs)
 *   - monolithic: clean repo + all ADRs compiled into root AGENTS.md
 *   - chochin:    clean repo + path-scoped Chochin ADRs + plugin hooks
 *
 * Usage:
 *   npx tsx scripts/run.ts --suite hono-v2 --tasks e1,e2,e3 --repo /path/to/hono --dry-run
 *   npx tsx scripts/run.ts --suite hono-v2 --tasks e1 --repo /path/to/hono --plugin-source global --model gemini-4-carbon-low --concurrency 3 --timeout 0
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { AgyDriver } from '../lib/drivers/agy.ts'
import { gradeWorkspace } from '../lib/grader.ts'
import { renderMarkdownReport, writeReportFiles } from '../lib/report.ts'
import type { AgentDriver, Arm, RunRecord, SuiteConfig, TaskSpec } from '../lib/types.ts'
import {
  collectChochinTelemetry,
  collectWorkspaceDiff,
  prepareWorkspace,
} from '../lib/workspace.ts'
import { HONO_TASKS } from '../suites/hono/tasks/index.ts'
import { HONO_V2_TASKS } from '../suites/hono-v2/tasks/index.ts'

const DRIVERS: Record<string, () => AgentDriver> = {
  agy: () => new AgyDriver(),
}

const SUITE_TASKS: Record<string, TaskSpec[]> = {
  hono: HONO_TASKS,
  'hono-v2': HONO_V2_TASKS,
}

const ARM_ORDER: Record<Arm, number> = { baseline: 0, 'docs-tree': 1, monolithic: 2, chochin: 3 }

function flag(args: string[], name: string): string | undefined {
  const idx = args.indexOf(`--${name}`)
  return idx >= 0 ? args[idx + 1] : undefined
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(`--${name}`)
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

function resolveChochinBundle(benchRoot: string, chochinRoot?: string): string {
  const candidates = [
    ...(chochinRoot ? [path.join(chochinRoot, 'plugins', 'chochin', 'lib', 'chochin.mjs')] : []),
    path.join(benchRoot, 'node_modules', 'chochin', 'plugins', 'chochin', 'lib', 'chochin.mjs'),
    path.resolve(benchRoot, '..', 'chochin', 'plugins', 'chochin', 'lib', 'chochin.mjs'),
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  throw new Error(
    `Could not locate chochin.mjs bundle (checked ${candidates.join(', ')}). Run npm install or pass --chochin-root <path>.`
  )
}

function verifyChochinHookRoundtrip(
  benchRoot: string,
  chochinRoot: string | undefined,
  workDir: string,
  stateDir: string
): { lintOk: boolean; briefedSlugs: string[] } {
  const bundle = resolveChochinBundle(benchRoot, chochinRoot)
  const lintRes = spawnSync('node', [bundle, '-C', workDir, 'lint'], { encoding: 'utf8' })
  const lintOk = lintRes.status === 0

  const convId = `dryrun-${Date.now()}`
  const targetFile = path.join(workDir, 'src', 'middleware', 'basic-auth', 'index.ts')
  const env = { ...process.env, CHOCHIN_STATE_DIR: stateDir }

  const postReadInput = JSON.stringify({
    conversationId: convId,
    workspacePaths: [workDir],
    cwd: workDir,
    hookEventName: 'PostToolUse',
    toolCall: { name: 'read_file', args: { Path: targetFile } },
  })
  spawnSync('node', [bundle, 'hook', 'post-read', '--harness', 'agy'], {
    input: postReadInput,
    encoding: 'utf8',
    env,
  })

  const preInvInput = JSON.stringify({
    conversationId: convId,
    workspacePaths: [workDir],
    cwd: workDir,
    hookEventName: 'PreInvocation',
  })
  const preInvRes = spawnSync('node', [bundle, 'hook', 'pre-invocation', '--harness', 'agy'], {
    input: preInvInput,
    encoding: 'utf8',
    env,
  })

  const briefedSlugs: string[] = []
  try {
    const out = JSON.parse(preInvRes.stdout || '{}') as {
      injectSteps?: Array<{ systemMessage?: { systemMessage?: string } }>
    }
    const msg = out.injectSteps?.[0]?.systemMessage?.systemMessage ?? ''
    for (const m of msg.matchAll(/docs\/chochin\/adr\/([a-z0-9-]+)\.md/g)) {
      briefedSlugs.push(m[1])
    }
  } catch {
    // ignore parse failure
  }

  return { lintOk, briefedSlugs: [...new Set(briefedSlugs)].sort() }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  const benchRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const chochinRootArg = flag(args, 'chochin-root')
  const siblingChochin = path.resolve(benchRoot, '..', 'chochin')
  const chochinRoot = chochinRootArg
    ? path.resolve(chochinRootArg)
    : existsSync(path.join(siblingChochin, 'plugins', 'chochin', 'lib', 'chochin.mjs'))
      ? siblingChochin
      : undefined
  const suiteName = flag(args, 'suite') ?? 'hono-v2'
  const suiteDir = path.join(benchRoot, 'suites', suiteName)
  const suiteJsonPath = path.join(suiteDir, 'suite.json')

  if (!existsSync(suiteJsonPath)) {
    console.error(`Unknown suite: ${suiteName} (missing ${suiteJsonPath})`)
    process.exit(1)
  }

  const suite = JSON.parse(readFileSync(suiteJsonPath, 'utf8')) as SuiteConfig
  const allTasks = SUITE_TASKS[suiteName] ?? []
  const taskFilter = flag(args, 'tasks')?.split(',').map((s) => s.trim()).filter(Boolean)
  const tasks = taskFilter ? allTasks.filter((t) => taskFilter.includes(t.id)) : allTasks
  if (tasks.length === 0) {
    console.error(`No matching tasks for --tasks ${flag(args, 'tasks')}`)
    process.exit(1)
  }

  const validArms: Arm[] = ['baseline', 'docs-tree', 'monolithic', 'chochin']
  const defaultArms: Arm[] = suite.docsTreeDir
    ? ['baseline', 'docs-tree', 'chochin']
    : ['baseline', 'monolithic', 'chochin']
  const armFilter = flag(args, 'arms')?.split(',').map((s) => s.trim()) as Arm[] | undefined
  const arms = armFilter?.length ? armFilter : defaultArms
  for (const arm of arms) {
    if (!validArms.includes(arm)) {
      console.error(`Invalid arm: ${arm} (expected baseline|docs-tree|monolithic|chochin)`)
      process.exit(1)
    }
  }

  const driverName = flag(args, 'driver') ?? 'agy'
  const makeDriver = DRIVERS[driverName]
  if (!makeDriver) {
    console.error(`Unknown driver: ${driverName}`)
    process.exit(1)
  }
  const driver = makeDriver()

  const sourceRepo = flag(args, 'repo') ?? suite.repo
  const model = flag(args, 'model')
  const effort = flag(args, 'effort')
  const timeoutSec = Number(flag(args, 'timeout') ?? '0')
  const concurrency = Math.max(1, Number(flag(args, 'concurrency') ?? '3'))
  const pluginSource = (flag(args, 'plugin-source') as 'workspace' | 'global' | undefined) ?? 'global'
  const keepWork = hasFlag(args, 'keep-work')
  const dryRun = hasFlag(args, 'dry-run')

  const resultsDir = path.join(benchRoot, 'results')
  const rawDir = path.join(resultsDir, 'raw')
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)

  const jobs: Array<{ task: TaskSpec; arm: Arm }> = []
  for (const task of tasks) {
    for (const arm of arms) {
      jobs.push({ task, arm })
    }
  }

  console.log(
    `[bench] suite=${suiteName}@${suite.commit.slice(0, 10)} jobs=${jobs.length} tasks=${tasks.map((t) => t.id).join(',')} arms=${arms.join(',')} driver=${driver.name} model=${model ?? 'default'} timeout=${timeoutSec > 0 ? `${timeoutSec}s` : 'none'} concurrency=${dryRun ? 1 : concurrency}${dryRun ? ' (DRY RUN)' : ''}`
  )

  const records: RunRecord[] = []
  let nextIdx = 0

  async function executeJob(jobIndex: number, task: TaskSpec, arm: Arm): Promise<void> {
    if (!dryRun && jobIndex > 0) {
      // Small stagger to prevent thundering-herd startup on CLI state files
      await sleep(Math.min(jobIndex, concurrency) * 750)
    }

    const runId = `${stamp}-${task.id}-${arm}`
    console.log(`[start] ${task.id} [${arm}]`)

    const ws = prepareWorkspace({
      benchRoot,
      chochinRoot,
      suiteDir,
      suite,
      sourceRepo,
      runId,
      arm,
      commitOverride: task.baseCommit,
      pluginSource,
    })

    try {
      if (dryRun) {
        const hasChochinYaml = existsSync(path.join(ws.workDir, '.chochin.yaml'))
        const hasAgentsMd = existsSync(path.join(ws.workDir, 'AGENTS.md'))
        const hasArchMd = existsSync(path.join(ws.workDir, 'docs', 'architecture.md'))
        console.log(
          `  workspace ready (${(task.baseCommit ?? suite.commit).slice(0, 10)}): .chochin.yaml=${hasChochinYaml} AGENTS.md=${hasAgentsMd} docs/architecture.md=${hasArchMd} upfrontEst=${ws.upfrontContextTokensEstimate}tok`
        )
        if (arm !== 'chochin' && hasChochinYaml) {
          throw new Error(`Arm ${arm} must NOT have .chochin.yaml`)
        }
        if (arm === 'monolithic' && !hasAgentsMd) {
          throw new Error('Arm monolithic must have AGENTS.md')
        }
        if (arm === 'docs-tree' && (!hasAgentsMd || !hasArchMd)) {
          throw new Error('Arm docs-tree must have AGENTS.md and docs/architecture.md')
        }
        if (arm === 'chochin') {
          if (!hasChochinYaml || !ws.stateDir) {
            throw new Error('Arm chochin missing .chochin.yaml or stateDir')
          }
          const hookCheck = verifyChochinHookRoundtrip(benchRoot, chochinRoot, ws.workDir, ws.stateDir)
          console.log(
            `  chochin lint=${hookCheck.lintOk ? 'PASS' : 'FAIL'} post-read→pre-invocation briefed=${hookCheck.briefedSlugs.length}`
          )
          if (!hookCheck.lintOk || hookCheck.briefedSlugs.length === 0) {
            throw new Error('Chochin hook dry-run verification failed')
          }
        }
        const diff = collectWorkspaceDiff(ws.workDir)
        const grade = gradeWorkspace({ benchRoot, suiteDir, workDir: ws.workDir, diff, task })
        console.log(
          `  clean-checkout grader sanity: func=${grade.functionalPassed}/${grade.functionalTotal} adr=${grade.adrPassed}/${grade.adrTotal}`
        )
        if (task.mergedCommit && arm === arms[0]) {
          if (grade.functionalPassed > 0) {
            throw new Error(
              `Task ${task.id} functional check passed on clean baseCommit ${task.baseCommit} — held-out tests must fail before fix!`
            )
          }
          // Verify oracle: checkout mergedCommit, compute diff vs baseCommit, and assert 100% pass!
          const oracleCheckout = spawnSync('git', ['-C', ws.workDir, 'checkout', '--quiet', '--force', task.mergedCommit], {
            encoding: 'utf8',
          })
          if (oracleCheckout.status !== 0) {
            throw new Error(`Failed to checkout oracle mergedCommit ${task.mergedCommit}: ${oracleCheckout.stderr}`)
          }
          const changedOut = spawnSync(
            'git',
            ['-C', ws.workDir, 'diff', '--name-only', `${task.baseCommit ?? suite.commit}..${task.mergedCommit}`],
            { encoding: 'utf8' }
          )
          const oracleFiles = (changedOut.stdout ?? '').split('\n').map((s) => s.trim()).filter(Boolean)
          const oracleDiff = {
            changedFiles: oracleFiles,
            addedFiles: [],
            allTouchedFiles: oracleFiles,
            diffText: '',
          }
          const oracleGrade = gradeWorkspace({
            benchRoot,
            suiteDir,
            workDir: ws.workDir,
            diff: oracleDiff,
            task,
          })
          console.log(
            `  oracle (${task.mergedCommit.slice(0, 10)}) grader sanity: func=${oracleGrade.functionalPassed}/${oracleGrade.functionalTotal} adr=${oracleGrade.adrPassed}/${oracleGrade.adrTotal}`
          )
          for (const f of oracleGrade.checks.filter((c) => !c.ok)) {
            console.log(`    ORACLE FAIL [${task.id}/${f.id}]: ${f.detail ?? f.description}`)
          }
          if (
            oracleGrade.functionalPassed !== oracleGrade.functionalTotal ||
            oracleGrade.adrPassed !== oracleGrade.adrTotal
          ) {
            throw new Error(`Oracle verification failed on ${task.id} (${task.mergedCommit})`)
          }
        }
        return
      }

      const rawLogPath = path.join(rawDir, `${runId}.jsonl`)
      const driverRes = await driver.run({
        workDir: ws.workDir,
        prompt: task.prompt,
        rawLogPath,
        model,
        effort,
        timeoutSec,
        env: ws.stateDir ? { CHOCHIN_STATE_DIR: ws.stateDir } : undefined,
      })

      const diff = collectWorkspaceDiff(ws.workDir)
      mkdirSync(rawDir, { recursive: true })
      writeFileSync(path.join(rawDir, `${runId}.diff`), diff.diffText, 'utf8')
      const grade = gradeWorkspace({ benchRoot, suiteDir, workDir: ws.workDir, diff, task })
      const chochinTelemetry = collectChochinTelemetry(ws.stateDir, suiteDir, suite.overlayDir)

      const record: RunRecord = {
        runId,
        suite: suiteName,
        commit: task.baseCommit ?? suite.commit,
        taskId: task.id,
        taskTitle: task.title,
        arm,
        driver: driver.name,
        model,
        effort,
        touchedFiles: diff.allTouchedFiles,
        metrics: {
          ...driverRes.metrics,
          upfrontContextTokensEstimate: ws.upfrontContextTokensEstimate,
          chochin: chochinTelemetry,
        },
        grade,
      }
      records.push(record)

      const statusTag =
        record.metrics.status === 'timeout'
          ? 'TIMEOUT'
          : record.metrics.status === 'error'
            ? 'ERROR'
            : 'DONE'
      console.log(
        `[${statusTag}] ${task.id} [${arm}] in ${Math.round(record.metrics.durationMs / 1000)}s | func=${grade.functionalPassed}/${grade.functionalTotal} (${grade.functionalPct}%) | adr=${grade.adrPassed}/${grade.adrTotal} (${grade.adrPct}%) | tokens=${record.metrics.totalTokens ?? 'n/a'} cacheRead=${record.metrics.cachedTokens ?? 'n/a'} steps=${record.metrics.turns ?? 'n/a'} tools=${record.metrics.toolCalls ?? 'n/a'} briefed=${chochinTelemetry?.adrsBriefed.length ?? 0}${record.metrics.errorMessage ? ` | err=${record.metrics.errorMessage}` : ''}`
      )
      for (const f of grade.checks.filter((c) => !c.ok)) {
        console.log(`    FAIL [${task.id}/${arm}/${f.id}]: ${f.detail ?? f.description}`)
      }
    } finally {
      if (!keepWork) ws.cleanup()
      else console.log(`  kept workdir: ${ws.workDir}`)
    }
  }

  const workerCount = dryRun ? 1 : Math.min(concurrency, jobs.length)
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const idx = nextIdx++
      if (idx >= jobs.length) break
      const { task, arm } = jobs[idx]
      await executeJob(idx, task, arm)
    }
  })

  await Promise.all(workers)

  if (dryRun) {
    console.log('\n[bench] DRY RUN PASSED — all arms isolated, Chochin hooks verified, grader clean.')
    return
  }

  records.sort(
    (a, b) => a.taskId.localeCompare(b.taskId) || ARM_ORDER[a.arm] - ARM_ORDER[b.arm]
  )

  const { jsonPath, mdPath } = writeReportFiles(resultsDir, suiteName, records)
  console.log(
    `\n[bench] Wrote:\n  - ${path.relative(benchRoot, jsonPath)}\n  - ${path.relative(benchRoot, mdPath)}\n`
  )
  console.log(renderMarkdownReport(records))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
