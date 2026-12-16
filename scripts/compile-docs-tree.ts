#!/usr/bin/env tsx
/**
 * Compiles a benchmark suite's accepted ADRs into a realistic hierarchical docs tree:
 *   AGENTS.md  ->  docs/architecture.md  ->  docs/arch/<domain>.md
 *
 * This models how mature engineering teams actually structure agent-readable docs:
 * a concise root AGENTS.md pointing to a high-level architecture guide that links out
 * to domain/feature slices — with 100% content parity to the Chochin ADR overlay.
 *
 * Usage:
 *   npx tsx benchmarks/scripts/compile-docs-tree.ts benchmarks/suites/hono-v2
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'

interface Frontmatter {
  status?: string
  tags?: string[]
  scope?: string[]
}

interface ParsedAdr {
  slug: string
  title: string
  fm: Frontmatter
  body: string
}

interface DomainSlice {
  id: string
  title: string
  summary: string
  areas: string
}

const DOMAIN_SLICES: DomainSlice[] = [
  {
    id: 'core-and-packaging',
    title: 'Core Runtime, Request Lifecycle & Packaging',
    summary: 'Zero-dependency Web Standards policy, ESM-only exports, request body caching, and HTTPException error contracts.',
    areas: '`src/index.ts`, `src/request.ts`, `src/http-exception.ts`, `package.json`, `jsr.json`, `build/**`',
  },
  {
    id: 'routers',
    title: 'Routers & Path Matching',
    summary: 'Router interface contract, SmartRouter fallback, compiled router freezing, zero-alloc match tuples, and uniform pattern validation.',
    areas: '`src/router/**`, `src/router.ts`',
  },
  {
    id: 'middleware',
    title: 'Built-In Middlewares',
    summary: 'Middleware isolation and naming, response-transform HEAD/status guards, Vary header appending, auth timing-safe checks, and Deno/NodeNext module augmentation.',
    areas: '`src/middleware/**`, `build/dts-plugins.ts`',
  },
  {
    id: 'helpers',
    title: 'Helpers (Cookie, Proxy, Streaming, Adapter Env)',
    summary: 'Runtime detection/env access, signed cookie MAC binding, cookie prefix enforcement, proxy hop-by-hop stripping, and streaming frame cleanup.',
    areas: '`src/helper/**`',
  },
  {
    id: 'client-and-validator',
    title: 'RPC Client & Request Validators',
    summary: 'Validator media-type dispatch and null-prototype maps, RPC client DetailedError handling, host-override guards, and class-instance preservation.',
    areas: '`src/client/**`, `src/validator/**`',
  },
  {
    id: 'jsx',
    title: 'JSX SSR & DOM Rendering',
    summary: 'Default HTML escaping with raw() sentinels and async provider context isolation.',
    areas: '`src/jsx/**`',
  },
  {
    id: 'adapters',
    title: 'Runtime Adapters',
    summary: 'Adapter package isolation, platform API confinement, header sanitization, multi-value Set-Cookie, and BOM/binary body preservation.',
    areas: '`adapters/**`',
  },
  {
    id: 'utils-and-security',
    title: 'Leaf Utilities & Security Invariants',
    summary: 'Stateless leaf utils boundary, prototype-pollution guards, ReDoS-free linear parsers, explicit JWT/crypto algorithms, and dynamic regex escaping.',
    areas: '`src/utils/**` (cross-cutting security invariants)',
  },
]

function parseAdr(raw: string, filename: string): ParsedAdr {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n+([\s\S]*)$/)
  if (!match) {
    throw new Error(`Missing YAML frontmatter in ${filename}`)
  }
  const fm = (YAML.parse(match[1]) ?? {}) as Frontmatter
  const body = match[2].trim()
  const titleMatch = body.match(/^#\s+(.+)$/m)
  return {
    slug: filename.replace(/\.md$/, ''),
    title: titleMatch ? titleMatch[1].trim() : filename.replace(/\.md$/, ''),
    fm,
    body,
  }
}

function classifyDomain(adr: ParsedAdr): string {
  const scopes = adr.fm.scope ?? []
  const tags = adr.fm.tags ?? []
  const hasScope = (prefix: string) => scopes.some((s) => s.startsWith(prefix))

  if (hasScope('adapters/') || tags.includes('adapter')) return 'adapters'
  if (hasScope('src/router/')) return 'routers'
  if (hasScope('src/jsx/')) return 'jsx'
  if (hasScope('src/client/') || hasScope('src/validator/')) {
    if (hasScope('src/middleware/')) return 'middleware'
    return 'client-and-validator'
  }
  if (hasScope('src/middleware/')) return 'middleware'
  if (hasScope('src/helper/')) return 'helpers'
  if (hasScope('src/utils/')) return 'utils-and-security'
  return 'core-and-packaging'
}

function main(): void {
  const suiteArg = process.argv[2]
  if (!suiteArg) {
    console.error('Usage: compile-docs-tree.ts <suite-dir>')
    process.exit(1)
  }
  const suiteDir = path.resolve(suiteArg)
  const adrDir = path.join(suiteDir, 'overlay', 'docs', 'chochin', 'adr')
  const outRoot = path.join(suiteDir, 'docs-tree')
  const archDir = path.join(outRoot, 'docs', 'arch')

  rmSync(outRoot, { recursive: true, force: true })
  mkdirSync(archDir, { recursive: true })

  const files = readdirSync(adrDir)
    .filter((f) => f.endsWith('.md'))
    .sort()

  const buckets = new Map<string, ParsedAdr[]>()
  for (const d of DOMAIN_SLICES) buckets.set(d.id, [])

  let activeCount = 0
  for (const file of files) {
    const adr = parseAdr(readFileSync(path.join(adrDir, file), 'utf8'), file)
    if (adr.fm.status === 'deprecated' || adr.fm.status === 'superseded') continue
    activeCount++
    const domain = classifyDomain(adr)
    buckets.get(domain)!.push(adr)
  }

  // 1. Root AGENTS.md — concise real-world pointer to high-level architecture doc
  const agentsMd = [
    '# Repository Guide',
    '',
    'Hono is a zero-dependency TypeScript web framework built on Web Standards.',
    '',
    '## Architecture & Engineering Guidelines',
    '',
    'Before making changes, read [`docs/architecture.md`](docs/architecture.md) for the high-level architecture overview and links to subsystem-specific design docs under `docs/arch/`.',
    '',
    'Follow the invariants and conventions documented in every domain guide relevant to the files you edit.',
    '',
  ].join('\n')
  writeFileSync(path.join(outRoot, 'AGENTS.md'), agentsMd, 'utf8')

  // 2. High-level docs/architecture.md linking to domain slices
  const archLines: string[] = [
    '# Architecture Overview',
    '',
    'Hono is organized into independent Web Standards layers (`src/` core, routers, middleware, helpers, client, validator, JSX, and leaf utils) plus isolated runtime adapter packages under `adapters/`.',
    '',
    '## Subsystem Design Guides',
    '',
    'Consult the guide(s) covering the subsystems you are changing:',
    '',
  ]
  for (const slice of DOMAIN_SLICES) {
    const items = buckets.get(slice.id) ?? []
    if (items.length === 0) continue
    archLines.push(
      `- **[${slice.title}](arch/${slice.id}.md)** (${slice.areas}) — ${slice.summary}`
    )
  }
  archLines.push('')
  writeFileSync(path.join(outRoot, 'docs', 'architecture.md'), archLines.join('\n'), 'utf8')

  // 3. Domain slice files under docs/arch/<domain>.md
  let totalBytes = agentsMd.length + archLines.join('\n').length
  for (const slice of DOMAIN_SLICES) {
    const items = buckets.get(slice.id) ?? []
    if (items.length === 0) continue
    const lines: string[] = [
      `# ${slice.title}`,
      '',
      `Covers: ${slice.areas}`,
      '',
      slice.summary,
      '',
    ]
    for (const adr of items) {
      const scopeLine = (adr.fm.scope ?? []).map((s) => `\`${s}\``).join(', ')
      const headingFixed = adr.body.replace(/^# /m, '## ').replace(/^## /gm, '### ')
      lines.push('---', '', headingFixed, '', `- **Applies to:** ${scopeLine}`, '')
    }
    const content = lines.join('\n').trimEnd() + '\n'
    totalBytes += content.length
    writeFileSync(path.join(archDir, `${slice.id}.md`), content, 'utf8')
  }

  console.log(
    `Wrote ${path.relative(process.cwd(), outRoot)} (${activeCount} active ADRs across ${DOMAIN_SLICES.length} domain slices; AGENTS.md=${agentsMd.length}B ~${Math.ceil(agentsMd.length / 4)}tok, total=${totalBytes}B)`
  )
}

main()
