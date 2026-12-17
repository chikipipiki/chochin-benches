import { spawn } from 'node:child_process'
import { createWriteStream, mkdirSync } from 'node:fs'
import path from 'node:path'
import type { AgentDriver, DriverRunOptions, DriverRunResult } from '../types.ts'

interface ParsedStats {
  conversationId?: string
  resultStatus?: string
  errorMessage?: string
  finishedReason?: string
  inputTokens?: number
  outputTokens?: number
  thinkingTokens?: number
  cachedTokens?: number
  totalTokens?: number
  turns: number
  toolCalls: number
}

function asNum(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined
}

function applyUsage(obj: Record<string, unknown>, out: ParsedStats, overwrite: boolean): void {
  const input =
    asNum(obj.input_tokens) ?? asNum(obj.inputTokens) ?? asNum(obj.prompt_tokens)
  const output =
    asNum(obj.output_tokens) ?? asNum(obj.outputTokens) ?? asNum(obj.completion_tokens)
  const thinking = asNum(obj.thinking_tokens) ?? asNum(obj.thinkingTokens)
  const cached =
    asNum(obj.cache_read_tokens) ??
    asNum(obj.cached_tokens) ??
    asNum(obj.cachedTokens) ??
    asNum(obj.cache_read_input_tokens)
  const total = asNum(obj.total_tokens) ?? asNum(obj.totalTokens)

  const set = (key: 'inputTokens' | 'outputTokens' | 'thinkingTokens' | 'cachedTokens' | 'totalTokens', val: number | undefined) => {
    if (val === undefined) return
    out[key] = overwrite ? val : (out[key] ?? 0) + val
  }

  set('inputTokens', input)
  set('outputTokens', output)
  set('thinkingTokens', thinking)
  set('cachedTokens', cached)
  set('totalTokens', total)
}

export function parseAgyStreamJson(raw: string): ParsedStats {
  const stepSum: ParsedStats = { turns: 0, toolCalls: 0 }
  let finalResultUsage: ParsedStats | undefined
  let conversationId: string | undefined
  let resultStatus: string | undefined
  let errorMessage: string | undefined
  let finishedReason: string | undefined

  for (const line of raw.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('{')) continue
    let ev: Record<string, unknown>
    try {
      ev = JSON.parse(trimmed) as Record<string, unknown>
    } catch {
      continue
    }

    if (typeof ev.conversation_id === 'string' && ev.conversation_id) {
      conversationId = ev.conversation_id
    }

    const evName = String(ev.event ?? ev.type ?? '').toLowerCase()

    if (evName === 'step_update' && ev.step_update && typeof ev.step_update === 'object') {
      const su = ev.step_update as Record<string, unknown>
      if (typeof su.conversation_id === 'string' && su.conversation_id) {
        conversationId = su.conversation_id
      }
      const state = String(su.state ?? '').toUpperCase()
      const stepType = String(su.step_type ?? '').toLowerCase()
      if (state === 'DONE') {
        if (stepType === 'tool') stepSum.toolCalls++
        else if (stepType === 'agent_response') stepSum.turns++
        if (su.usage && typeof su.usage === 'object') {
          applyUsage(su.usage as Record<string, unknown>, stepSum, false)
        }
      }
    } else if (evName === 'result' && ev.result && typeof ev.result === 'object') {
      const res = ev.result as Record<string, unknown>
      if (typeof res.conversation_id === 'string' && res.conversation_id) {
        conversationId = res.conversation_id
      }
      if (typeof res.status === 'string') resultStatus = res.status
      if (typeof res.error === 'string' && res.error) errorMessage = res.error
      if (typeof res.finished_reason === 'string') finishedReason = res.finished_reason
      if (res.usage && typeof res.usage === 'object') {
        finalResultUsage = { turns: stepSum.turns, toolCalls: stepSum.toolCalls }
        applyUsage(res.usage as Record<string, unknown>, finalResultUsage, true)
      }
    }
  }

  const out: ParsedStats = finalResultUsage
    ? {
        ...finalResultUsage,
        turns: stepSum.turns,
        toolCalls: stepSum.toolCalls,
        conversationId,
        resultStatus,
        errorMessage,
        finishedReason,
      }
    : { ...stepSum, conversationId, resultStatus, errorMessage, finishedReason }

  if (
    out.totalTokens === undefined &&
    (out.inputTokens !== undefined || out.outputTokens !== undefined)
  ) {
    out.totalTokens = (out.inputTokens ?? 0) + (out.outputTokens ?? 0)
  }

  return out
}

const QUOTA_ERROR_RE = /RESOURCE_EXHAUSTED|Individual quota reached|quota.*reached|\bcode 429\b/i

export function isQuotaErrorText(text: string): boolean {
  return QUOTA_ERROR_RE.test(text)
}

export function parseQuotaResetSeconds(text: string): number | undefined {
  const m = text.match(/Resets in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i)
  if (!m) return undefined
  const hours = Number(m[1] ?? 0)
  const mins = Number(m[2] ?? 0)
  const secs = Number(m[3] ?? 0)
  const total = hours * 3600 + mins * 60 + secs
  return total > 0 ? total : undefined
}

export class AgyDriver implements AgentDriver {
  readonly name = 'agy'

  async run(opts: DriverRunOptions): Promise<DriverRunResult> {
    const hasTimeout = opts.timeoutSec > 0
    const args: string[] = []
    if (opts.resumeConversationId) {
      args.push('--resume', opts.resumeConversationId)
    }
    args.push(
      '-p',
      opts.prompt,
      '--output-format',
      'stream-json',
      '--dangerously-skip-permissions',
    )
    if (hasTimeout) args.push('--print-timeout', `${opts.timeoutSec}s`)
    if (opts.model) args.push('--model', opts.model)
    if (opts.effort) args.push('--effort', opts.effort)

    mkdirSync(path.dirname(opts.rawLogPath), { recursive: true })
    const logStream = createWriteStream(opts.rawLogPath, {
      encoding: 'utf8',
      flags: opts.resumeConversationId ? 'a' : 'w',
    })
    if (opts.resumeConversationId) {
      logStream.write(`\n--- RESUME ${new Date().toISOString()} (${opts.resumeConversationId}) ---\n`)
    }

    const started = Date.now()
    const { stdout, stderr, exitCode, timedOut } = await new Promise<{
      stdout: string
      stderr: string
      exitCode: number | null
      timedOut: boolean
    }>((resolve) => {
      const child = spawn('agy', args, {
        cwd: opts.workDir,
        env: { ...process.env, ...opts.env },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      const outChunks: Buffer[] = []
      const errChunks: Buffer[] = []
      let hitTimeout = false

      child.stdout.on('data', (chunk: Buffer) => {
        outChunks.push(chunk)
        logStream.write(chunk)
      })
      child.stderr.on('data', (chunk: Buffer) => errChunks.push(chunk))

      const killTimer = hasTimeout
        ? setTimeout(() => {
            hitTimeout = true
            child.kill('SIGTERM')
            setTimeout(() => child.kill('SIGKILL'), 5000).unref()
          }, (opts.timeoutSec + 30) * 1000)
        : undefined

      child.on('error', (err) => {
        if (killTimer) clearTimeout(killTimer)
        errChunks.push(Buffer.from(String(err)))
        resolve({
          stdout: Buffer.concat(outChunks).toString('utf8'),
          stderr: Buffer.concat(errChunks).toString('utf8'),
          exitCode: null,
          timedOut: hitTimeout,
        })
      })

      child.on('close', (code, signal) => {
        if (killTimer) clearTimeout(killTimer)
        resolve({
          stdout: Buffer.concat(outChunks).toString('utf8'),
          stderr: Buffer.concat(errChunks).toString('utf8'),
          exitCode: code,
          timedOut: hitTimeout || signal === 'SIGTERM',
        })
      })
    })
    const durationMs = Date.now() - started

    if (stderr) {
      logStream.write(`\n--- STDERR ---\n${stderr}`)
    }
    await new Promise<void>((res) => logStream.end(res))

    const parsed = parseAgyStreamJson(stdout)
    const printTimedOut =
      timedOut || parsed.finishedReason === 'print_timeout' || stdout.includes('"finished_reason":"print_timeout"')
    const combinedErrText = `${parsed.errorMessage ?? ''}\n${stderr}\n${stdout.slice(-2000)}`
    const hitQuota = isQuotaErrorText(combinedErrText)
    const quotaResetSec = hitQuota ? parseQuotaResetSeconds(combinedErrText) : undefined
    const status: 'ok' | 'timeout' | 'error' | 'paused_quota' = hitQuota
      ? 'paused_quota'
      : printTimedOut
        ? 'timeout'
        : parsed.resultStatus === 'ERROR' || (exitCode !== null && exitCode !== 0)
          ? 'error'
          : 'ok'
    const processedPromptTokens =
      parsed.inputTokens !== undefined || parsed.cachedTokens !== undefined
        ? (parsed.inputTokens ?? 0) + (parsed.cachedTokens ?? 0)
        : undefined

    return {
      rawLogPath: opts.rawLogPath,
      metrics: {
        durationMs,
        exitCode,
        timedOut: printTimedOut,
        status,
        errorMessage: parsed.errorMessage ?? (hitQuota ? 'Quota reached' : undefined),
        quotaResetSec,
        conversationId: parsed.conversationId ?? opts.resumeConversationId,
        inputTokens: parsed.inputTokens,
        outputTokens: parsed.outputTokens,
        thinkingTokens: parsed.thinkingTokens,
        cachedTokens: parsed.cachedTokens,
        processedPromptTokens,
        totalTokens: parsed.totalTokens,
        turns: parsed.turns || undefined,
        toolCalls: parsed.toolCalls || undefined,
      },
    }
  }
}
