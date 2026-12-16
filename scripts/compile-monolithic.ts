#!/usr/bin/env tsx
/**
 * Compiles a benchmark suite's path-scoped Chochin ADRs into a single
 * monolithic AGENTS.monolithic.md file for Arm B (apples-to-apples content parity).
 *
 * Usage:
 *   npx tsx benchmarks/scripts/compile-monolithic.ts benchmarks/suites/hono
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'

interface Frontmatter {
  status?: string
  tags?: string[]
  scope?: string[]
}

function parseAdr(raw: string, filename: string): { fm: Frontmatter; body: string } {
  const match = raw.match(/^---\n([\s\S]*?)\n---\n+([\s\S]*)$/)
  if (!match) {
    throw new Error(`Missing YAML frontmatter in ${filename}`)
  }
  return {
    fm: (YAML.parse(match[1]) ?? {}) as Frontmatter,
    body: match[2].trim(),
  }
}

function main(): void {
  const suiteArg = process.argv[2]
  if (!suiteArg) {
    console.error('Usage: compile-monolithic.ts <suite-dir>')
    process.exit(1)
  }
  const suiteDir = path.resolve(suiteArg)
  const adrDir = path.join(suiteDir, 'overlay', 'docs', 'chochin', 'adr')
  const files = readdirSync(adrDir)
    .filter((f) => f.endsWith('.md'))
    .sort()

  const sections: string[] = [
    '# Architecture Decision Records (Monolithic)',
    '',
    'Follow every architecture decision below whenever your changes touch its listed scope.',
    '',
  ]

  for (const file of files) {
    const slug = file.replace(/\.md$/, '')
    const raw = readFileSync(path.join(adrDir, file), 'utf8')
    const { fm, body } = parseAdr(raw, file)
    if (fm.status === 'deprecated' || fm.status === 'superseded') continue

    const scopeLine = (fm.scope ?? []).map((s) => `\`${s}\``).join(', ')
    const tagsLine = (fm.tags ?? []).join(', ')
    const headingFixed = body.replace(/^# /m, `## [${slug}] `).replace(/^## /gm, '### ')

    sections.push('---', '')
    sections.push(headingFixed, '')
    sections.push(`- **Scope:** ${scopeLine}`)
    sections.push(`- **Tags:** ${tagsLine}`, '')
  }

  const outPath = path.join(suiteDir, 'AGENTS.monolithic.md')
  const output = sections.join('\n').trimEnd() + '\n'
  writeFileSync(outPath, output, 'utf8')

  const approxTokens = Math.ceil(output.length / 4)
  console.log(
    `Wrote ${path.relative(process.cwd(), outPath)} (${files.length} ADRs, ${output.length} bytes, ~${approxTokens} tokens)`
  )
}

main()
