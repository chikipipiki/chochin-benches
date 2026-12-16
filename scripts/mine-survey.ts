#!/usr/bin/env tsx
/**
 * Retrospective ADR mining survey script.
 *
 * Scans a local TS/JS git repository in one zero-LLM pass and prints a compact
 * markdown digest covering:
 *   1. Repo metadata & package surface
 *   2. Domain map under src/ (file counts, LOC, subdomains)
 *   3. Cross-domain import matrix (layering boundaries)
 *   4. Runtime / API invariant matrix (node:*, crypto, HTTPException, etc.)
 *   5. Git history hotspots (churn + architectural commit subjects)
 *   6. Exemplar file candidates per domain for targeted spot-reading
 *
 * Usage:
 *   npx tsx benchmarks/scripts/mine-survey.ts <repo-path> [--src src] [--commits 200]
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'

interface FileEntry {
  rel: string
  domain: string
  subdomain: string
  isTest: boolean
  lines: number
  content: string
}

const SKIP_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  'coverage',
  '.turbo',
  '.next',
])

const TEST_RE = /(\.(test|spec)\.[cm]?[jt]sx?$)|(^|\/)__tests__\//
const CODE_RE = /\.[cm]?[jt]sx?$/
const IMPORT_RE =
  /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g

const SIGNALS: Array<{ label: string; re: RegExp }> = [
  { label: 'node:*', re: /['"]node:[^'"]+['"]/ },
  { label: 'HTTPException', re: /\bHTTPException\b/ },
  { label: 'crypto.subtle', re: /\bcrypto\.subtle\b/ },
  { label: 'timingSafeEqual', re: /\btimingSafeEqual\b/ },
  { label: 'createMiddleware', re: /\bcreateMiddleware\b/ },
  { label: 'ReadableStream', re: /\bReadableStream\b/ },
  { label: 'AbortController/Signal', re: /\bAbort(?:Controller|Signal)\b/ },
  { label: 'Vary header', re: /['"]Vary['"]/i },
  { label: 'process.env', re: /\bprocess\.env\b/ },
  { label: 'raw/html', re: /\b(?:raw|html)\b/ },
]

function walkCode(root: string, dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkCode(root, full, out)
    } else if (entry.isFile() && CODE_RE.test(entry.name)) {
      out.push(path.relative(root, full).split(path.sep).join('/'))
    }
  }
  return out
}

function domainOf(rel: string, srcPrefix: string): { domain: string; subdomain: string } {
  const stripped = rel.startsWith(`${srcPrefix}/`) ? rel.slice(srcPrefix.length + 1) : rel
  const parts = stripped.split('/')
  if (parts.length === 1) return { domain: '(root)', subdomain: parts[0] }
  if (parts.length === 2) return { domain: parts[0], subdomain: parts[1] }
  return { domain: parts[0], subdomain: parts[1] }
}

function resolveImportTarget(fromRel: string, spec: string): string | null {
  if (!spec.startsWith('.')) return null
  const joined = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), spec))
  return joined.replace(/\.js$/, '.ts')
}

function git(repo: string, args: string[]): string {
  try {
    return execFileSync('git', ['-C', repo, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 16 * 1024 * 1024,
    }).trim()
  } catch {
    return ''
  }
}

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/[^\n]*/g, '$1')
}

function main(): void {
  const args = process.argv.slice(2)
  const repoArg = args.find((a) => !a.startsWith('--'))
  if (!repoArg) {
    console.error('Usage: mine-survey.ts <repo-path> [--src src] [--commits 200]')
    process.exit(1)
  }
  const srcFlagIdx = args.indexOf('--src')
  const srcDirName = srcFlagIdx >= 0 ? args[srcFlagIdx + 1] : 'src'
  const commitsIdx = args.indexOf('--commits')
  const commitLimit = commitsIdx >= 0 ? Number(args[commitsIdx + 1]) : 200

  const repo = path.resolve(repoArg)
  const srcRoot = path.join(repo, srcDirName)
  if (!existsSync(srcRoot) || !statSync(srcRoot).isDirectory()) {
    console.error(`Source directory not found: ${srcRoot}`)
    process.exit(1)
  }

  const head = git(repo, ['rev-parse', 'HEAD'])
  const headSubject = git(repo, ['log', '-1', '--format=%ci %s'])
  const pkgPath = path.join(repo, 'package.json')
  const pkg = existsSync(pkgPath) ? JSON.parse(readFileSync(pkgPath, 'utf8')) : {}

  const allRels = walkCode(repo, srcRoot).sort()
  const files: FileEntry[] = allRels.map((rel) => {
    const content = readFileSync(path.join(repo, rel), 'utf8')
    const { domain, subdomain } = domainOf(rel, srcDirName)
    return {
      rel,
      domain,
      subdomain,
      isTest: TEST_RE.test(rel),
      lines: content.split('\n').length,
      content,
    }
  })

  const srcFiles = files.filter((f) => !f.isTest)
  const testFiles = files.filter((f) => f.isTest)

  // 1. Metadata
  console.log(`# Survey: ${pkg.name ?? path.basename(repo)} @ ${head.slice(0, 12)}`)
  console.log('')
  console.log(`- **Commit:** \`${head}\` (${headSubject})`)
  console.log(`- **Version / License:** ${pkg.version ?? 'n/a'} / ${pkg.license ?? 'n/a'}`)
  console.log(
    `- **Runtime deps:** ${Object.keys(pkg.dependencies ?? {}).length} | **Subpath exports:** ${Object.keys(pkg.exports ?? {}).length}`
  )
  console.log(
    `- **Files under \`${srcDirName}/\`:** ${srcFiles.length} source (${srcFiles.reduce((s, f) => s + f.lines, 0)} LOC), ${testFiles.length} test`
  )

  // 2. Domain map
  const byDomain = new Map<string, FileEntry[]>()
  for (const f of srcFiles) {
    const list = byDomain.get(f.domain) ?? []
    list.push(f)
    byDomain.set(f.domain, list)
  }

  console.log('\n## 1. Domain Map\n')
  console.log('| Domain | Source Files | Test Files | LOC | Subdomains (sample) |')
  console.log('|---|---:|---:|---:|---|')
  const sortedDomains = [...byDomain.entries()].sort((a, b) => b[1].length - a[1].length)
  for (const [domain, list] of sortedDomains) {
    const tests = testFiles.filter((f) => f.domain === domain).length
    const loc = list.reduce((s, f) => s + f.lines, 0)
    const subs = [...new Set(list.map((f) => f.subdomain))].sort()
    const subSample =
      subs.length > 10 ? `${subs.slice(0, 10).join(', ')} (+${subs.length - 10})` : subs.join(', ')
    console.log(`| \`${domain}\` | ${list.length} | ${tests} | ${loc} | ${subSample} |`)
  }

  // 3. Cross-domain import matrix
  const edges = new Map<string, Map<string, number>>()
  const sameDomainCrossSub = new Map<string, number>()
  const externalSpecs = new Map<string, Set<string>>()

  for (const f of srcFiles) {
    for (const m of stripComments(f.content).matchAll(IMPORT_RE)) {
      const spec = m[1]
      if (!spec.startsWith('.')) {
        const set = externalSpecs.get(spec) ?? new Set()
        set.add(f.domain)
        externalSpecs.set(spec, set)
        continue
      }
      const target = resolveImportTarget(f.rel, spec)
      if (!target || !target.startsWith(`${srcDirName}/`)) continue
      const targetInfo = domainOf(target, srcDirName)
      if (targetInfo.domain !== f.domain) {
        const row = edges.get(f.domain) ?? new Map<string, number>()
        row.set(targetInfo.domain, (row.get(targetInfo.domain) ?? 0) + 1)
        edges.set(f.domain, row)
      } else if (targetInfo.subdomain !== f.subdomain && !f.subdomain.endsWith('.ts')) {
        sameDomainCrossSub.set(f.domain, (sameDomainCrossSub.get(f.domain) ?? 0) + 1)
      }
    }
  }

  console.log('\n## 2. Cross-Domain Import Matrix (Source Only)\n')
  console.log('| From Domain | Imports Domains (edge count) | Intra-domain Cross-Subdomain Edges |')
  console.log('|---|---|---:|')
  for (const [domain] of sortedDomains) {
    const row = edges.get(domain)
    const targets = row
      ? [...row.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([t, c]) => `\`${t}\` (${c})`)
          .join(', ')
      : '*(none — leaf)*'
    console.log(`| \`${domain}\` | ${targets} | ${sameDomainCrossSub.get(domain) ?? 0} |`)
  }

  console.log('\n### Non-Relative / External Imports in Source\n')
  if (externalSpecs.size === 0) {
    console.log('*(none)*')
  } else {
    for (const [spec, domains] of [...externalSpecs.entries()].sort()) {
      console.log(`- \`${spec}\` → ${[...domains].sort().join(', ')}`)
    }
  }

  // 4. Signal / Invariant matrix
  console.log('\n## 3. API & Runtime Signal Matrix (Files Matching)\n')
  console.log('| Signal | Domains (file count) |')
  console.log('|---|---|')
  for (const sig of SIGNALS) {
    const hits = new Map<string, number>()
    for (const f of srcFiles) {
      if (sig.re.test(f.content)) {
        hits.set(f.domain, (hits.get(f.domain) ?? 0) + 1)
      }
    }
    const summary =
      hits.size === 0
        ? '*(none)*'
        : [...hits.entries()]
            .sort((a, b) => b[1] - a[1])
            .map(([d, c]) => `\`${d}\` (${c})`)
            .join(', ')
    console.log(`| ${sig.label} | ${summary} |`)
  }

  // 5. Git history hotspots
  const logOut = git(repo, [
    'log',
    `-n`,
    String(commitLimit),
    '--name-only',
    '--pretty=format:===%h %s',
  ])
  const churn = new Map<string, number>()
  const interestingCommits: string[] = []
  const ARCH_RE = /\b(security|fix|feat|refactor|deprecat|break|header|cors|csrf|jwt|auth|stream|router|jsx|client|adapter|validator|cookie|cache)\b/i

  for (const line of logOut.split('\n')) {
    if (line.startsWith('===')) {
      const msg = line.slice(3)
      if (ARCH_RE.test(msg) && interestingCommits.length < 25) {
        interestingCommits.push(msg)
      }
    } else if (line.startsWith(`${srcDirName}/`) && !TEST_RE.test(line)) {
      churn.set(line, (churn.get(line) ?? 0) + 1)
    }
  }

  console.log(`\n## 4. Top Churn Source Files (Last ${commitLimit} Commits)\n`)
  const topChurn = [...churn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20)
  for (const [file, count] of topChurn) {
    console.log(`- \`${file}\` (${count})`)
  }

  console.log('\n### Sample Recent Architectural / Security / Feature Commits\n')
  for (const msg of interestingCommits.slice(0, 20)) {
    console.log(`- ${msg}`)
  }

  // 6. Exemplar candidates (compact, non-barrel files per domain)
  console.log('\n## 5. Exemplar File Candidates (for Targeted Spot-Reading)\n')
  for (const [domain, list] of sortedDomains) {
    const candidates = list
      .filter((f) => f.lines >= 30 && f.lines <= 260 && !f.rel.endsWith('/types.ts'))
      .sort((a, b) => (churn.get(b.rel) ?? 0) - (churn.get(a.rel) ?? 0) || a.lines - b.lines)
      .slice(0, 4)
    const formatted = candidates.map((f) => `\`${f.rel}\` (${f.lines}L)`).join(', ')
    console.log(`- **\`${domain}\`**: ${formatted || '*(no 30–260L candidate)*'}`)
  }
}

main()
