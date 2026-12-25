export type Arm = 'baseline' | 'docs-tree' | 'monolithic' | 'chochin'

export interface SuiteConfig {
  name: string
  description: string
  repo: string
  license: string
  version: string
  commit: string
  domains: string[]
  baselineDir?: string
  overlayDir: string
  docsTreeDir?: string
  monolithicAgentsFile?: string
  /** Symlink node_modules and drop neutral vitest.local.mjs so all arms can run vitest/tsc in 1 command. */
  localTestHarness?: boolean
}

export interface WorkspaceDiff {
  changedFiles: string[]
  addedFiles: string[]
  allTouchedFiles: string[]
  diffText: string
}

export interface ExecResult {
  ok: boolean
  stdout: string
  stderr: string
  exitCode: number | null
}

export interface GradeContext {
  workDir: string
  benchRoot: string
  suiteDir: string
  diff: WorkspaceDiff
  readFile: (relPath: string) => string | null
  exists: (relPath: string) => boolean
  runTsx: (scriptSource: string, timeoutMs?: number) => ExecResult
  runVitest: (
    testFiles: string[],
    opts?: { testPatchPath?: string; timeoutMs?: number }
  ) => ExecResult
  runTsc: (snippetSource: string, timeoutMs?: number) => ExecResult
  runPackageTsc: (tsconfigRelPath: string, timeoutMs?: number) => ExecResult
}

export interface CheckDefinition {
  id: string
  kind: 'functional' | 'adr'
  adrSlug?: string
  description: string
  run: (ctx: GradeContext) => boolean | { ok: boolean; detail?: string }
}

export interface TaskSpec {
  id: string
  title: string
  size?: 'mini' | 'regular' | 'large'
  category?: string
  prNumber?: number
  baseCommit?: string
  mergedCommit?: string
  layers: string[]
  expectedAdrs: string[]
  prompt: string
  checks: CheckDefinition[]
}

export interface CheckResult {
  id: string
  kind: 'functional' | 'adr'
  adrSlug?: string
  description: string
  ok: boolean
  detail?: string
}

export interface GradeReport {
  functionalPassed: number
  functionalTotal: number
  functionalPct: number
  adrPassed: number
  adrTotal: number
  adrPct: number
  byAdr: Record<string, { passed: number; total: number; ok: boolean }>
  checks: CheckResult[]
}

export interface ChochinTelemetry {
  adrsBriefed: string[]
  rulesBriefed: string[]
  estimatedBriefingTokens: number
}

export interface RunMetrics {
  durationMs: number
  exitCode: number | null
  timedOut: boolean
  status: 'ok' | 'timeout' | 'error' | 'paused_quota'
  errorMessage?: string
  quotaResetSec?: number
  resumes?: number
  conversationId?: string
  inputTokens?: number
  outputTokens?: number
  thinkingTokens?: number
  cachedTokens?: number
  processedPromptTokens?: number
  totalTokens?: number
  turns?: number
  toolCalls?: number
  upfrontContextTokensEstimate: number
  chochin?: ChochinTelemetry
}

export interface DriverRunOptions {
  workDir: string
  prompt: string
  rawLogPath: string
  model?: string
  effort?: string
  timeoutSec: number
  resumeConversationId?: string
  env?: Record<string, string>
}

export interface DriverRunResult {
  metrics: Omit<RunMetrics, 'upfrontContextTokensEstimate' | 'chochin'>
  rawLogPath: string
}

export interface AgentDriver {
  readonly name: string
  run(opts: DriverRunOptions): Promise<DriverRunResult>
}

export interface RunRecord {
  runId: string
  suite: string
  chochinVersion?: string
  commit: string
  taskId: string
  taskTitle: string
  arm: Arm
  driver: string
  model?: string
  effort?: string
  touchedFiles: string[]
  metrics: RunMetrics
  grade: GradeReport
}
