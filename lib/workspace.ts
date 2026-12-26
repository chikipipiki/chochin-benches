import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import path from 'node:path'
import type { Arm, ChochinTelemetry, SuiteConfig, WorkspaceDiff } from './types.ts'

export interface PreparedWorkspace {
  workDir: string
  stateDir?: string
  upfrontContextTokensEstimate: number
  cleanup: () => void
}

const SCAFFOLD_PREFIXES = [
  '.chochin.yaml',
  'docs/chochin/',
  'docs/architecture.md',
  'docs/ARCHITECTURE.md',
  'docs/arch/',
  'docs/subsystems/',
  'docs/guides/',
  'docs/security.md',
  'docs/testing.md',
  'docs/build-and-packaging.md',
  'docs/utils-and-internals.md',
  '.agents/',
  'AGENTS.md',
  'vitest.local.mjs',
]

function isScaffoldPath(rel: string): boolean {
  return SCAFFOLD_PREFIXES.some((p) => (p.endsWith('/') ? rel.startsWith(p) : rel === p))
}

function git(cwd: string, args: string[]): string {
  return execFileSync('git', ['-C', cwd, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 16 * 1024 * 1024,
  })
}

export function prepareWorkspace(opts: {
  benchRoot: string
  chochinRoot?: string
  suiteDir: string
  suite: SuiteConfig
  sourceRepo: string
  runId: string
  arm: Arm
  commitOverride?: string
  pluginSource?: 'workspace' | 'global'
}): PreparedWorkspace {
  const workBase = path.join(opts.benchRoot, '.work')
  mkdirSync(workBase, { recursive: true })

  const workDir = path.join(workBase, opts.runId)
  const stateDir = opts.arm === 'chochin' ? path.join(workBase, `${opts.runId}-state`) : undefined

  rmSync(workDir, { recursive: true, force: true })
  if (stateDir) {
    rmSync(stateDir, { recursive: true, force: true })
    mkdirSync(stateDir, { recursive: true, mode: 0o700 })
  }

  const isLocal = existsSync(opts.sourceRepo)
  const cloneArgs = isLocal
    ? ['clone', '--quiet', '--no-hardlinks', opts.sourceRepo, workDir]
    : ['clone', '--quiet', '--depth', '50', opts.sourceRepo, workDir]
  execFileSync('git', cloneArgs, { stdio: ['ignore', 'pipe', 'pipe'] })
  git(workDir, ['checkout', '--quiet', opts.commitOverride ?? opts.suite.commit])

  if (opts.suite.localTestHarness) {
    const benchNodeModules = path.join(opts.benchRoot, 'node_modules')
    const destNodeModules = path.join(workDir, 'node_modules')
    if (existsSync(benchNodeModules) && !existsSync(destNodeModules)) {
      symlinkSync(benchNodeModules, destNodeModules, 'dir')
    }
    const localVitestSrc = path.join(opts.benchRoot, 'lib', 'vitest.bench.mjs')
    if (existsSync(localVitestSrc)) {
      cpSync(localVitestSrc, path.join(workDir, 'vitest.local.mjs'))
    }
  }

  let upfrontContextTokensEstimate = 0

  if (opts.arm === 'baseline') {
    if (opts.suite.baselineDir) {
      const baselineSrc = path.join(opts.suiteDir, opts.suite.baselineDir)
      cpSync(baselineSrc, workDir, { recursive: true })
      const agentsPath = path.join(workDir, 'AGENTS.md')
      if (existsSync(agentsPath)) {
        upfrontContextTokensEstimate = Math.ceil(readFileSync(agentsPath, 'utf8').length / 4)
      }
    }
  } else if (opts.arm === 'docs-tree') {
    if (!opts.suite.docsTreeDir) {
      throw new Error(`Suite ${opts.suite.name} does not define docsTreeDir for arm 'docs-tree'`)
    }
    const docsTreeSrc = path.join(opts.suiteDir, opts.suite.docsTreeDir)
    cpSync(docsTreeSrc, workDir, { recursive: true })
    const agentsPath = path.join(workDir, 'AGENTS.md')
    if (existsSync(agentsPath)) {
      upfrontContextTokensEstimate = Math.ceil(readFileSync(agentsPath, 'utf8').length / 4)
    }
  } else if (opts.arm === 'monolithic') {
    if (!opts.suite.monolithicAgentsFile) {
      throw new Error(`Suite ${opts.suite.name} does not define monolithicAgentsFile for arm 'monolithic'`)
    }
    const monoSrc = path.join(opts.suiteDir, opts.suite.monolithicAgentsFile)
    const monoContent = readFileSync(monoSrc, 'utf8')
    const destAgents = path.join(workDir, 'AGENTS.md')
    if (existsSync(destAgents)) {
      const existing = readFileSync(destAgents, 'utf8')
      writeFileSync(destAgents, `${existing.trimEnd()}\n\n${monoContent}`, 'utf8')
    } else {
      writeFileSync(destAgents, monoContent, 'utf8')
    }
    upfrontContextTokensEstimate = Math.ceil(monoContent.length / 4)
  } else if (opts.arm === 'chochin') {
    const overlayDir = path.join(opts.suiteDir, opts.suite.overlayDir)
    cpSync(overlayDir, workDir, { recursive: true })
    const agentsPath = path.join(workDir, 'AGENTS.md')
    if (existsSync(agentsPath)) {
      upfrontContextTokensEstimate = Math.ceil(readFileSync(agentsPath, 'utf8').length / 4)
    }

    if ((opts.pluginSource ?? 'global') === 'workspace') {
      if (!opts.chochinRoot) {
        throw new Error(
          "Arm chochin with --plugin-source workspace requires --chochin-root <path-to-chochin-repo> (or use --plugin-source global)"
        )
      }
      const agentsDir = path.join(workDir, '.agents')
      mkdirSync(agentsDir, { recursive: true })
      const pluginsPath = path.join(opts.chochinRoot, 'plugins')
      writeFileSync(
        path.join(agentsDir, 'plugins.json'),
        JSON.stringify({ entries: [{ path: pluginsPath }] }, null, 2) + '\n',
        'utf8'
      )
    }
  }

  return {
    workDir,
    stateDir,
    upfrontContextTokensEstimate,
    cleanup: () => {
      rmSync(workDir, { recursive: true, force: true })
      if (stateDir) rmSync(stateDir, { recursive: true, force: true })
    },
  }
}

export function attachExistingWorkspace(opts: {
  workDir: string
  stateDir?: string
  upfrontContextTokensEstimate: number
}): PreparedWorkspace {
  return {
    workDir: opts.workDir,
    stateDir: opts.stateDir,
    upfrontContextTokensEstimate: opts.upfrontContextTokensEstimate,
    cleanup: () => {
      rmSync(opts.workDir, { recursive: true, force: true })
      if (opts.stateDir) rmSync(opts.stateDir, { recursive: true, force: true })
    },
  }
}

export function collectWorkspaceDiff(workDir: string): WorkspaceDiff {
  const statusOut = git(workDir, ['status', '--porcelain', '-uall'])
  const changedFiles: string[] = []
  const addedFiles: string[] = []

  for (const rawLine of statusOut.split('\n')) {
    if (!rawLine.trim()) continue
    const code = rawLine.slice(0, 2)
    const rel = rawLine.slice(3).trim().replace(/^"|"$/g, '')
    if (isScaffoldPath(rel)) continue
    if (code === '??' || code.includes('A')) {
      addedFiles.push(rel)
    } else {
      changedFiles.push(rel)
    }
  }

  const trackedDiff = git(workDir, [
    'diff',
    '--',
    '.',
    ':!AGENTS.md',
    ':!.chochin.yaml',
    ':!docs/chochin',
    ':!docs/architecture.md',
    ':!docs/ARCHITECTURE.md',
    ':!docs/arch',
    ':!docs/subsystems',
    ':!docs/guides',
    ':!docs/security.md',
    ':!docs/testing.md',
    ':!docs/build-and-packaging.md',
    ':!docs/utils-and-internals.md',
    ':!.agents',
    ':!vitest.local.mjs',
  ])
  const addedSnippets = addedFiles.map((rel) => {
    const content = readFileSync(path.join(workDir, rel), 'utf8')
    return `+++ b/${rel}\n${content}`
  })

  return {
    changedFiles: changedFiles.sort(),
    addedFiles: addedFiles.sort(),
    allTouchedFiles: [...new Set([...changedFiles, ...addedFiles])].sort(),
    diffText: [trackedDiff, ...addedSnippets].filter(Boolean).join('\n'),
  }
}

export function collectChochinTelemetry(
  stateDir: string | undefined,
  suiteDir: string,
  overlayDirName: string
): ChochinTelemetry | undefined {
  if (!stateDir || !existsSync(stateDir)) return undefined

  const adrs = new Set<string>()
  const rules = new Set<string>()
  const adrDir = path.join(suiteDir, overlayDirName, 'docs', 'chochin', 'adr')

  for (const entry of readdirSync(stateDir)) {
    if (!entry.endsWith('.json')) continue
    try {
      const parsed = JSON.parse(readFileSync(path.join(stateDir, entry), 'utf8')) as {
        shown?: string[]
      }
      for (const rawKey of parsed.shown ?? []) {
        const sep = rawKey.indexOf('\0')
        const key = sep >= 0 ? rawKey.slice(sep + 1) : rawKey
        if (key.startsWith('rule:')) rules.add(key.slice(5))
        else if (key && existsSync(path.join(adrDir, `${key}.md`))) adrs.add(key)
      }
    } catch {
      // Ignore malformed/partial state files
    }
  }

  // Estimate briefing footprint: Chochin injects concise 1-line summaries per matched ADR
  // (~220 chars each) plus full ADR content only when explicitly read; compute both summary + full upper bound.
  let summaryBytes = 0
  for (const slug of adrs) {
    const adrPath = path.join(adrDir, `${slug}.md`)
    const text = readFileSync(adrPath, 'utf8')
    const titleMatch = text.match(/^# (.+)$/m)
    const decMatch = text.match(/## Decision\n+([^\n]+)/)
    summaryBytes += (titleMatch?.[1]?.length ?? 40) + (decMatch?.[1]?.length ?? 180) + 40
  }

  return {
    adrsBriefed: [...adrs].sort(),
    rulesBriefed: [...rules].sort(),
    estimatedBriefingTokens: Math.ceil(summaryBytes / 4),
  }
}
