import { existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export interface ResolvedChochinVersion {
  version: string
  source: string
  warning?: string
}

function readJsonVersion(filePath: string): string | undefined {
  if (!existsSync(filePath)) return undefined
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as { version?: unknown }
    return typeof parsed.version === 'string' && parsed.version.trim()
      ? parsed.version.trim()
      : undefined
  } catch {
    return undefined
  }
}

export function normalizeVersionTag(version: string): string {
  const cleaned = version.trim().replace(/^v+/, '')
  return `v${cleaned || 'unknown'}`
}

export function getVersionResultsDir(resultsRoot: string, version: string): string {
  return path.join(resultsRoot, normalizeVersionTag(version))
}

export function resolveChochinVersion(opts: {
  benchRoot: string
  pluginSource: 'workspace' | 'global'
  chochinRoot?: string
}): ResolvedChochinVersion {
  const localPkgPath = path.join(opts.benchRoot, 'node_modules', 'chochin', 'package.json')
  const localPkgVersion = readJsonVersion(localPkgPath)

  if (opts.pluginSource === 'global') {
    const globalPluginPath = path.join(
      os.homedir(),
      '.gemini',
      'config',
      'plugins',
      'chochin',
      '.antigravity-plugin',
      'plugin.json'
    )
    const globalVersion = readJsonVersion(globalPluginPath)
    if (globalVersion) {
      const warning =
        localPkgVersion && localPkgVersion !== globalVersion
          ? `Chochin version mismatch: global plugin is v${globalVersion} (${globalPluginPath}) but node_modules/chochin is v${localPkgVersion}.`
          : undefined
      return { version: globalVersion, source: globalPluginPath, warning }
    }
    if (localPkgVersion) {
      return {
        version: localPkgVersion,
        source: localPkgPath,
        warning: `Global Chochin plugin manifest not found at ${globalPluginPath}; falling back to node_modules/chochin v${localPkgVersion}.`,
      }
    }
    return {
      version: 'unknown',
      source: 'unknown',
      warning: `Could not detect Chochin version from ${globalPluginPath} or ${localPkgPath}.`,
    }
  }

  const workspaceCandidates = opts.chochinRoot
    ? [
        path.join(opts.chochinRoot, '.antigravity-plugin', 'plugin.json'),
        path.join(opts.chochinRoot, 'plugins', 'chochin', '.antigravity-plugin', 'plugin.json'),
        path.join(opts.chochinRoot, 'package.json'),
      ]
    : []

  for (const candidate of workspaceCandidates) {
    const ver = readJsonVersion(candidate)
    if (ver) {
      return { version: ver, source: candidate }
    }
  }

  if (localPkgVersion) {
    return { version: localPkgVersion, source: localPkgPath }
  }

  return {
    version: 'unknown',
    source: 'unknown',
    warning: 'Could not detect Chochin version from workspace checkout or node_modules/chochin.',
  }
}
