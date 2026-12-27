#!/usr/bin/env tsx
/**
 * Chochin Benchmark Runner (with job-level & mid-session quota resume).
 *
 * Runs multi-layer engineering tasks across arms (with parallel execution):
 *   - baseline:   clean pinned repo (no ADRs)
 *   - docs-tree:  clean repo + hierarchical AGENTS.md -> docs/architecture.md -> docs/arch/*.md
 *   - monolithic: clean repo + all ADRs compiled into root AGENTS.md
 *   - chochin:    clean repo + path-scoped Chochin ADRs + plugin hooks
 *
 * Usage:
 *   npx tsx scripts/run.ts --suite hono-v2 --tasks e1,e4,e5,e6 --repo /path/to/hono --dry-run
 *   npx tsx scripts/run.ts --suite hono-v2 --tasks e1,e4 --batch hono-v2-wave1 --repo /path/to/hono --model gemini-4-carbon-low --concurrency 3
 *   npx tsx scripts/run.ts --resume hono-v2-wave1
 *   npx tsx scripts/run.ts --resume hono-v2-wave1 --auto-resume
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getVersionResultsDir, resolveChochinVersion } from '../lib/chochin-version.ts'
import { AgyDriver } from '../lib/drivers/agy.ts'
import { gradeWorkspace } from '../lib/grader.ts'
import { renderMarkdownReport, writeReportFiles } from '../lib/report.ts'
import type { AgentDriver, Arm, RunMetrics, RunRecord, SuiteConfig, TaskSpec } from '../lib/types.ts'
import {
  attachExistingWorkspace,
  collectChochinTelemetry,
  collectWorkspaceDiff,
  prepareWorkspace,
} from '../lib/workspace.ts'
import { HONO_TASKS } from '../suites/hono/tasks/index.ts'
import { HONO_V2_TASKS } from '../suites/hono-v2/tasks/index.ts'
import { HONO_V3_TASKS } from '../suites/hono-v3/tasks/index.ts'

const DRIVERS: Record<string, () => AgentDriver> = {
  agy: () => new AgyDriver(),
}

const SUITE_TASKS: Record<string, TaskSpec[]> = {
  hono: HONO_TASKS,
  'hono-v2': HONO_V2_TASKS,
  'hono-v3': HONO_V3_TASKS,
}

const ARM_ORDER: Record<Arm, number> = { baseline: 0, 'docs-tree': 1, monolithic: 2, chochin: 3 }

const RESUME_PROMPT =
  'Quota has reset. Continue from where you left off in this workspace and complete the task.'

type DriverMetrics = Omit<RunMetrics, 'upfrontContextTokensEstimate' | 'chochin'>

interface JobCheckpoint {
  key: string
  taskId: string
  arm: Arm
  runId: string
  workDir?: string
  stateDir?: string
  rawLogPath: string
  upfrontContextTokensEstimate: number
  status: 'pending' | 'paused_quota' | 'ok' | 'error' | 'timeout'
  conversationId?: string
  resumes: number
  quotaResetSec?: number
  accumulatedMetrics?: DriverMetrics
  record?: RunRecord
}

interface BatchCheckpoint {
  batchId: string
  createdAt: string
  updatedAt: string
  suiteName: string
  sourceRepo: string
  driverName: string
  model?: string
  effort?: string
  pluginSource: 'workspace' | 'global'
  chochinRoot?: string
  chochinVersion?: string
  taskIds: string[]
  arms: Arm[]
  jobs: JobCheckpoint[]
}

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

function addOpt(a: number | undefined, b: number | undefined): number | undefined {
  if (a === undefined && b === undefined) return undefined
  return (a ?? 0) + (b ?? 0)
}

function mergeDriverMetrics(
  prev: DriverMetrics | undefined,
  next: DriverMetrics,
  resumes: number
): DriverMetrics {
  if (!prev) {
    return { ...next, resumes: resumes > 0 ? resumes : undefined }
  }
  const inputTokens = addOpt(prev.inputTokens, next.inputTokens)
  const cachedTokens = addOpt(prev.cachedTokens, next.cachedTokens)
  const processedPromptTokens =
    inputTokens !== undefined || cachedTokens !== undefined
      ? (inputTokens ?? 0) + (cachedTokens ?? 0)
      : addOpt(prev.processedPromptTokens, next.processedPromptTokens)
  return {
    durationMs: prev.durationMs + next.durationMs,
    exitCode: next.exitCode,
    timedOut: next.timedOut,
    status: next.status,
    errorMessage: next.errorMessage,
    quotaResetSec: next.quotaResetSec,
    resumes: resumes > 0 ? resumes : undefined,
    conversationId: next.conversationId ?? prev.conversationId,
    inputTokens,
    outputTokens: addOpt(prev.outputTokens, next.outputTokens),
    thinkingTokens: addOpt(prev.thinkingTokens, next.thinkingTokens),
    cachedTokens,
    processedPromptTokens,
    totalTokens: addOpt(prev.totalTokens, next.totalTokens),
    turns: addOpt(prev.turns, next.turns),
    toolCalls: addOpt(prev.toolCalls, next.toolCalls),
  }
}

function saveCheckpoint(checkpointPath: string, state: BatchCheckpoint): void {
  state.updatedAt = new Date().toISOString()
  mkdirSync(path.dirname(checkpointPath), { recursive: true })
  const tmpPath = `${checkpointPath}.${process.pid}.tmp`
  writeFileSync(tmpPath, JSON.stringify(state, null, 2) + '\n', 'utf8')
  renameSync(tmpPath, checkpointPath)
}

function resolveCheckpointPath(resultsDir: string, resumeArg: string): string {
  if (existsSync(resumeArg)) return path.resolve(resumeArg)
  const byId = path.join(resultsDir, 'batches', `${resumeArg}.json`)
  if (existsSync(byId)) return byId
  throw new Error(`Could not find batch checkpoint: ${resumeArg} (checked ${byId})`)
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
  const targetFile = path.join(workDir, 'src', 'client', 'client.ts')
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
    for (const m of msg.matchAll(/^\s{2}([a-z0-9-]+)\s+\[(?:accepted|undecided)\]/gm)) {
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
  const resultsRoot = path.join(benchRoot, 'results')
  const batchesDir = path.join(resultsRoot, 'batches')

  const resumeArg = flag(args, 'resume')
  const autoResume = hasFlag(args, 'auto-resume')
  const keepWork = hasFlag(args, 'keep-work')
  const dryRun = hasFlag(args, 'dry-run')
  const timeoutSec = Number(flag(args, 'timeout') ?? '0')
  const concurrency = Math.max(1, Number(flag(args, 'concurrency') ?? '3'))

  let checkpoint: BatchCheckpoint | undefined
  let checkpointPath: string | undefined

  if (resumeArg) {
    checkpointPath = resolveCheckpointPath(resultsRoot, resumeArg)
    checkpoint = JSON.parse(readFileSync(checkpointPath, 'utf8')) as BatchCheckpoint
  }

  const chochinRootArg = flag(args, 'chochin-root') ?? checkpoint?.chochinRoot
  const siblingChochin = path.resolve(benchRoot, '..', 'chochin')
  const chochinRoot = chochinRootArg
    ? path.resolve(chochinRootArg)
    : existsSync(path.join(siblingChochin, 'plugins', 'chochin', 'lib', 'chochin.mjs'))
      ? siblingChochin
      : undefined

  const suiteName = flag(args, 'suite') ?? checkpoint?.suiteName ?? 'hono-v2'
  const suiteDir = path.join(benchRoot, 'suites', suiteName)
  const suiteJsonPath = path.join(suiteDir, 'suite.json')
  if (!existsSync(suiteJsonPath)) {
    console.error(`Unknown suite: ${suiteName} (missing ${suiteJsonPath})`)
    process.exit(1)
  }
  const suite = JSON.parse(readFileSync(suiteJsonPath, 'utf8')) as SuiteConfig
  const allTasks = SUITE_TASKS[suiteName] ?? []
  const taskMap = new Map(allTasks.map((t) => [t.id, t]))

  const taskFilter = flag(args, 'tasks')?.split(',').map((s) => s.trim()).filter(Boolean)
  const taskIds = taskFilter ?? checkpoint?.taskIds ?? allTasks.map((t) => t.id)
  const tasks = taskIds.map((id) => {
    const t = taskMap.get(id)
    if (!t) {
      console.error(`Unknown task: ${id} in suite ${suiteName}`)
      process.exit(1)
    }
    return t
  })

  const validArms: Arm[] = ['baseline', 'docs-tree', 'monolithic', 'chochin']
  const defaultArms: Arm[] = suite.docsTreeDir
    ? ['baseline', 'docs-tree', 'chochin']
    : ['baseline', 'monolithic', 'chochin']
  const armFilter = flag(args, 'arms')?.split(',').map((s) => s.trim()) as Arm[] | undefined
  const arms = armFilter?.length ? armFilter : (checkpoint?.arms ?? defaultArms)
  for (const arm of arms) {
    if (!validArms.includes(arm)) {
      console.error(`Invalid arm: ${arm} (expected baseline|docs-tree|monolithic|chochin)`)
      process.exit(1)
    }
  }

  const driverName = flag(args, 'driver') ?? checkpoint?.driverName ?? 'agy'
  const makeDriver = DRIVERS[driverName]
  if (!makeDriver) {
    console.error(`Unknown driver: ${driverName}`)
    process.exit(1)
  }
  const driver = makeDriver()

  const sourceRepo = flag(args, 'repo') ?? checkpoint?.sourceRepo ?? suite.repo
  const model = flag(args, 'model') ?? checkpoint?.model
  const effort = flag(args, 'effort') ?? checkpoint?.effort
  const pluginSource =
    (flag(args, 'plugin-source') as 'workspace' | 'global' | undefined) ??
    checkpoint?.pluginSource ??
    'global'

  const resolvedChochin = resolveChochinVersion({ benchRoot, pluginSource, chochinRoot })
  if (resolvedChochin.warning) {
    console.warn(`[warn] ${resolvedChochin.warning}`)
  }
  const chochinVersion = checkpoint?.chochinVersion ?? resolvedChochin.version
  const resultsDir = getVersionResultsDir(resultsRoot, chochinVersion)
  const rawDir = path.join(resultsDir, 'raw')

  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const batchId = checkpoint?.batchId ?? flag(args, 'batch') ?? `${stamp}-${suiteName}`
  if (!checkpointPath) {
    checkpointPath = path.join(batchesDir, `${batchId}.json`)
  }

  if (!checkpoint) {
    const jobs: JobCheckpoint[] = []
    for (const task of tasks) {
      for (const arm of arms) {
        const runId = `${stamp}-${task.id}-${arm}`
        jobs.push({
          key: `${task.id}:${arm}`,
          taskId: task.id,
          arm,
          runId,
          rawLogPath: path.join(rawDir, `${runId}.jsonl`),
          upfrontContextTokensEstimate: 0,
          status: 'pending',
          resumes: 0,
        })
      }
    }
    checkpoint = {
      batchId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      suiteName,
      sourceRepo,
      driverName,
      model,
      effort,
      pluginSource,
      chochinRoot,
      chochinVersion,
      taskIds: tasks.map((t) => t.id),
      arms,
      jobs,
    }
  } else {
    // Allow adding new tasks/arms when resuming with expanded flags
    const existingKeys = new Set(checkpoint.jobs.map((j) => j.key))
    for (const task of tasks) {
      for (const arm of arms) {
        const key = `${task.id}:${arm}`
        if (!existingKeys.has(key)) {
          const runId = `${stamp}-${task.id}-${arm}`
          checkpoint.jobs.push({
            key,
            taskId: task.id,
            arm,
            runId,
            rawLogPath: path.join(rawDir, `${runId}.jsonl`),
            upfrontContextTokensEstimate: 0,
            status: 'pending',
            resumes: 0,
          })
        }
      }
    }
    checkpoint.sourceRepo = sourceRepo
    checkpoint.model = model
    checkpoint.effort = effort
    checkpoint.pluginSource = pluginSource
    checkpoint.chochinVersion = chochinVersion
  }

  const activeState = checkpoint
  const activeCheckpointPath = checkpointPath

  if (dryRun) {
    console.log(
      `[bench] suite=${suiteName}@${suite.commit.slice(0, 10)} chochin=v${chochinVersion} jobs=${activeState.jobs.length} tasks=${tasks.map((t) => t.id).join(',')} arms=${arms.join(',')} driver=${driver.name} (DRY RUN)`
    )
    for (const job of activeState.jobs) {
      const task = taskMap.get(job.taskId)!
      console.log(`[start] ${task.id} [${job.arm}]`)
      const ws = prepareWorkspace({
        benchRoot,
        chochinRoot,
        suiteDir,
        suite,
        sourceRepo,
        runId: job.runId,
        arm: job.arm,
        commitOverride: task.baseCommit,
        pluginSource,
      })
      try {
        const hasChochinYaml = existsSync(path.join(ws.workDir, '.chochin.yaml'))
        const hasAgentsMd = existsSync(path.join(ws.workDir, 'AGENTS.md'))
        const hasArchMd = existsSync(path.join(ws.workDir, 'docs', 'architecture.md'))
        console.log(
          `  workspace ready (${(task.baseCommit ?? suite.commit).slice(0, 10)}): .chochin.yaml=${hasChochinYaml} AGENTS.md=${hasAgentsMd} docs/architecture.md=${hasArchMd} upfrontEst=${ws.upfrontContextTokensEstimate}tok`
        )
        if (job.arm !== 'chochin' && hasChochinYaml) {
          throw new Error(`Arm ${job.arm} must NOT have .chochin.yaml`)
        }
        if (job.arm === 'monolithic' && !hasAgentsMd) {
          throw new Error('Arm monolithic must have AGENTS.md')
        }
        if (job.arm === 'docs-tree' && (!hasAgentsMd || !hasArchMd)) {
          throw new Error('Arm docs-tree must have AGENTS.md and docs/architecture.md')
        }
        if (job.arm === 'chochin') {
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
        if (task.mergedCommit && job.arm === arms[0]) {
          if (grade.functionalPassed > 0) {
            throw new Error(
              `Task ${task.id} functional check passed on clean baseCommit ${task.baseCommit} — held-out tests must fail before fix!`
            )
          }
          const oracleCheckout = spawnSync(
            'git',
            ['-C', ws.workDir, 'checkout', '--quiet', '--force', task.mergedCommit],
            { encoding: 'utf8' }
          )
          if (oracleCheckout.status !== 0) {
            throw new Error(`Failed to checkout oracle mergedCommit ${task.mergedCommit}: ${oracleCheckout.stderr}`)
          }
          const changedOut = spawnSync(
            'git',
            ['-C', ws.workDir, 'diff', '--name-only', `${task.baseCommit ?? suite.commit}..${task.mergedCommit}`],
            { encoding: 'utf8' }
          )
          const oracleFiles = (changedOut.stdout ?? '').split('\n').map((s) => s.trim()).filter(Boolean)
          const oracleGrade = gradeWorkspace({
            benchRoot,
            suiteDir,
            workDir: ws.workDir,
            diff: { changedFiles: oracleFiles, addedFiles: [], allTouchedFiles: oracleFiles, diffText: '' },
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
      } finally {
        if (!keepWork) ws.cleanup()
        else console.log(`  kept workdir: ${ws.workDir}`)
      }
    }
    console.log('\n[bench] DRY RUN PASSED — all arms isolated, Chochin hooks verified, grader clean.')
    return
  }

  saveCheckpoint(activeCheckpointPath, activeState)

  while (true) {
    const runnable = activeState.jobs.filter((j) => j.status !== 'ok')
    if (runnable.length === 0) break

    const doneCount = activeState.jobs.length - runnable.length
    console.log(
      `[bench] batch=${activeState.batchId} suite=${suiteName}@${suite.commit.slice(0, 10)} chochin=v${chochinVersion} remaining=${runnable.length}/${activeState.jobs.length} (done=${doneCount}) driver=${driver.name} model=${model ?? 'default'} timeout=${timeoutSec > 0 ? `${timeoutSec}s` : 'none'} concurrency=${concurrency}${autoResume ? ' auto-resume=on' : ''}`
    )

    let quotaTripped = false
    let nextIdx = 0

    async function executeJob(workerJobIdx: number, job: JobCheckpoint): Promise<void> {
      const task = taskMap.get(job.taskId)!
      if (workerJobIdx > 0) {
        await sleep(Math.min(workerJobIdx, concurrency) * 750)
      }
      if (quotaTripped) return

      const canResumeMidSession =
        job.status === 'paused_quota' &&
        Boolean(job.conversationId) &&
        Boolean(job.workDir) &&
        existsSync(job.workDir!)

      const ws = canResumeMidSession
        ? attachExistingWorkspace({
            workDir: job.workDir!,
            stateDir: job.stateDir,
            upfrontContextTokensEstimate: job.upfrontContextTokensEstimate,
          })
        : prepareWorkspace({
            benchRoot,
            chochinRoot,
            suiteDir,
            suite,
            sourceRepo,
            runId: job.runId,
            arm: job.arm,
            commitOverride: task.baseCommit,
            pluginSource,
          })

      if (!canResumeMidSession) {
        job.workDir = ws.workDir
        job.stateDir = ws.stateDir
        job.upfrontContextTokensEstimate = ws.upfrontContextTokensEstimate
        job.accumulatedMetrics = undefined
        job.conversationId = undefined
        job.resumes = 0
      } else {
        job.resumes += 1
      }
      saveCheckpoint(activeCheckpointPath, activeState)

      console.log(
        `[${canResumeMidSession ? `resume #${job.resumes}` : 'start'}] ${task.id} [${job.arm}]${canResumeMidSession ? ` (conv=${job.conversationId!.slice(0, 8)}...)` : ''}`
      )

      let preserveWorkspace = keepWork
      try {
        const driverRes = await driver.run({
          workDir: ws.workDir,
          prompt: canResumeMidSession ? RESUME_PROMPT : task.prompt,
          rawLogPath: job.rawLogPath,
          model,
          effort,
          timeoutSec,
          resumeConversationId: canResumeMidSession ? job.conversationId : undefined,
          env: ws.stateDir ? { CHOCHIN_STATE_DIR: ws.stateDir } : undefined,
        })

        const merged = mergeDriverMetrics(job.accumulatedMetrics, driverRes.metrics, job.resumes)
        job.accumulatedMetrics = merged
        job.conversationId = merged.conversationId
        job.quotaResetSec = merged.quotaResetSec

        const diff = collectWorkspaceDiff(ws.workDir)
        mkdirSync(rawDir, { recursive: true })
        writeFileSync(path.join(rawDir, `${job.runId}.diff`), diff.diffText, 'utf8')
        const grade = gradeWorkspace({ benchRoot, suiteDir, workDir: ws.workDir, diff, task })
        const chochinTelemetry = collectChochinTelemetry(ws.stateDir, suiteDir, suite.overlayDir)

        const record: RunRecord = {
          runId: job.runId,
          suite: suiteName,
          chochinVersion,
          commit: task.baseCommit ?? suite.commit,
          taskId: task.id,
          taskTitle: task.title,
          arm: job.arm,
          driver: driver.name,
          model,
          effort,
          touchedFiles: diff.allTouchedFiles,
          metrics: {
            ...merged,
            upfrontContextTokensEstimate: ws.upfrontContextTokensEstimate,
            chochin: chochinTelemetry,
          },
          grade,
        }

        job.status = merged.status
        job.record = record
        saveCheckpoint(activeCheckpointPath, activeState)

        if (merged.status === 'paused_quota') {
          quotaTripped = true
          preserveWorkspace = true
        }

        const statusTag =
          merged.status === 'paused_quota'
            ? 'PAUSED_QUOTA'
            : merged.status === 'timeout'
              ? 'TIMEOUT'
              : merged.status === 'error'
                ? 'ERROR'
                : 'DONE'
        const resumeNote = job.resumes > 0 ? ` resumes=${job.resumes}` : ''
        const resetNote = merged.quotaResetSec ? ` resetIn=${Math.ceil(merged.quotaResetSec / 60)}m` : ''
        console.log(
          `[${statusTag}] ${task.id} [${job.arm}] in ${Math.round(record.metrics.durationMs / 1000)}s${resumeNote} | func=${grade.functionalPassed}/${grade.functionalTotal} (${grade.functionalPct}%) | adr=${grade.adrPassed}/${grade.adrTotal} (${grade.adrPct}%) | promptTok=${record.metrics.processedPromptTokens ?? 'n/a'} steps=${record.metrics.turns ?? 'n/a'} tools=${record.metrics.toolCalls ?? 'n/a'} briefed=${chochinTelemetry?.adrsBriefed.length ?? 0}${resetNote}${record.metrics.errorMessage ? ` | err=${record.metrics.errorMessage}` : ''}`
        )
        for (const f of grade.checks.filter((c) => !c.ok)) {
          console.log(`    FAIL [${task.id}/${job.arm}/${f.id}]: ${f.detail ?? f.description}`)
        }
      } finally {
        if (!preserveWorkspace) {
          ws.cleanup()
          job.workDir = undefined
          job.stateDir = undefined
          saveCheckpoint(activeCheckpointPath, activeState)
        } else if (job.status === 'paused_quota') {
          console.log(`  preserved workspace for resume: ${ws.workDir}`)
        } else {
          console.log(`  kept workdir: ${ws.workDir}`)
        }
      }
    }

    const workerCount = Math.min(concurrency, runnable.length)
    const workers = Array.from({ length: workerCount }, async () => {
      while (true) {
        if (quotaTripped) break
        const idx = nextIdx++
        if (idx >= runnable.length) break
        await executeJob(idx, runnable[idx])
      }
    })
    await Promise.all(workers)

    const paused = activeState.jobs.filter((j) => j.status === 'paused_quota')
    const pending = activeState.jobs.filter((j) => j.status === 'pending')
    if (paused.length === 0 && pending.length === 0) {
      break
    }

    const okCount = activeState.jobs.filter((j) => j.status === 'ok').length
    const maxResetSec = Math.max(0, ...paused.map((j) => j.quotaResetSec ?? 0))

    if (autoResume && maxResetSec > 0) {
      const waitSec = maxResetSec + 60
      const wakeAt = new Date(Date.now() + waitSec * 1000).toISOString()
      console.log(
        `\n[bench] Quota paused (${okCount}/${activeState.jobs.length} done, ${paused.length} paused, ${pending.length} pending). Auto-resuming in ${Math.ceil(waitSec / 60)}m (at ${wakeAt})...\n`
      )
      await sleep(waitSec * 1000)
      continue
    }

    console.log(
      `\n[bench] Batch paused on quota (${okCount}/${activeState.jobs.length} done, ${paused.length} paused_quota, ${pending.length} pending).`
    )
    console.log(`[bench] Checkpoint saved: ${path.relative(benchRoot, activeCheckpointPath)}`)
    console.log(
      `[bench] Resume after quota resets:\n  npx tsx scripts/run.ts --resume ${activeState.batchId}${timeoutSec > 0 ? ` --timeout ${timeoutSec}` : ''} --concurrency ${concurrency}\n`
    )
    process.exit(2)
  }

  const records = activeState.jobs
    .map((j) => j.record)
    .filter((r): r is RunRecord => Boolean(r))
    .sort((a, b) => a.taskId.localeCompare(b.taskId) || ARM_ORDER[a.arm] - ARM_ORDER[b.arm])

  const { jsonPath, mdPath } = writeReportFiles(resultsDir, suiteName, records)
  console.log(
    `\n[bench] Batch ${activeState.batchId} complete! Wrote:\n  - ${path.relative(benchRoot, jsonPath)}\n  - ${path.relative(benchRoot, mdPath)}\n`
  )
  console.log(renderMarkdownReport(records))
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
