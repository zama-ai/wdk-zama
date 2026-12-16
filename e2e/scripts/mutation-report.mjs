// Summarises Stryker JSON reports for the test audit (e2e/AUDIT.md).
//
//   node e2e/scripts/mutation-report.mjs <report.json> [--tests] [--guards] [--survivors]
//   node e2e/scripts/mutation-report.mjs --compare <before.json> <after.json>
//
// A guard mutant is a mutant inside the test or body of an `if` that throws one of the refusal
// errors, or inside an `assert*` function. Unique kills need a run with `disableBail: true`,
// where Stryker records every test that kills a mutant and not only the first.

import { readFileSync } from 'node:fs'
import * as espree from 'espree'

const GUARD_ERRORS = new Set([
  'ValueError', 'UnsupportedRouteError', 'AccountRequiredError', 'PermitRequiredError',
  'UnsupportedAccountError', 'UnsupportedTokenError', 'MaximumFeeExceededError',
  'FeePriceRequiredError', 'NoSuchElementError', 'SwapError', 'ZamaWdkError'
])

const DETECTED = new Set(['Killed', 'Timeout'])
const VALID = new Set(['Killed', 'Timeout', 'Survived', 'NoCoverage'])

function load (path) {
  const report = JSON.parse(readFileSync(path, 'utf8'))
  const tests = new Map()

  for (const file of Object.values(report.testFiles ?? {})) {
    for (const test of file.tests) tests.set(test.id, test.name)
  }

  const mutants = []

  for (const [file, { source, mutants: fileMutants }] of Object.entries(report.files)) {
    const guards = guardRanges(source)

    for (const mutant of fileMutants) {
      const line = mutant.location.start.line

      mutants.push({
        ...mutant,
        file,
        // Start and end: two mutants of one operator can share a start position.
        key: `${file}:${line}:${mutant.location.start.column}-${mutant.location.end.line}:${mutant.location.end.column}:${mutant.mutatorName}:${mutant.replacement ?? ''}`,
        guard: guards.some(([from, to]) => line >= from && line <= to),
        killers: (mutant.killedBy ?? []).map(id => tests.get(id) ?? id)
      })
    }
  }

  return { mutants, tests }
}

function guardRanges (source) {
  const ast = espree.parse(source, { ecmaVersion: 'latest', sourceType: 'module', loc: true })
  const ranges = []

  const throwsGuard = node => {
    let found = false

    walk(node, child => {
      if (child.type === 'ThrowStatement' && child.argument?.type === 'NewExpression' && GUARD_ERRORS.has(child.argument.callee.name)) found = true
    })

    return found
  }

  walk(ast, node => {
    if (node.type === 'IfStatement' && throwsGuard(node.consequent)) {
      ranges.push([node.loc.start.line, node.consequent.loc.end.line])
    }

    const name = node.id?.name ?? node.key?.name

    if ((node.type === 'FunctionDeclaration' || node.type === 'MethodDefinition') && /^_?assert/.test(name ?? '')) {
      ranges.push([node.loc.start.line, node.loc.end.line])
    }
  })

  return ranges
}

function walk (node, visit) {
  if (!node || typeof node.type !== 'string') return

  visit(node)

  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(child => walk(child, visit))
    else if (value && typeof value.type === 'string') walk(value, visit)
  }
}

function score (mutants) {
  const valid = mutants.filter(m => VALID.has(m.status))
  const detected = valid.filter(m => DETECTED.has(m.status))

  return { valid: valid.length, detected: detected.length, score: 100 * detected.length / valid.length }
}

const pct = n => n.toFixed(2)
const args = process.argv.slice(2)

if (args[0] === '--compare') {
  const before = load(args[1]).mutants
  const after = new Map(load(args[2]).mutants.map(m => [m.key, m]))
  const b = score(before)
  const a = score([...after.values()])

  console.log(`score before ${pct(b.score)}% (${b.detected}/${b.valid}), after ${pct(a.score)}% (${a.detected}/${a.valid})`)

  const lostGuards = before.filter(m => m.guard && DETECTED.has(m.status) && !DETECTED.has(after.get(m.key)?.status))

  console.log(`guard mutants detected before: ${before.filter(m => m.guard && DETECTED.has(m.status)).length}, no longer detected after: ${lostGuards.length}`)

  for (const m of lostGuards) console.log(`  LOST ${m.file}:${m.location.start.line} ${m.mutatorName} ${m.replacement ?? ''}`)

  process.exitCode = lostGuards.length > 0 || a.score < b.score - 2 ? 1 : 0
} else {
  const { mutants, tests } = load(args[0])
  const s = score(mutants)
  const byStatus = {}

  for (const m of mutants) byStatus[m.status] = (byStatus[m.status] ?? 0) + 1

  console.log(`mutants ${mutants.length}, ${JSON.stringify(byStatus)}, score ${pct(s.score)}% (${s.detected}/${s.valid})`)
  console.log(`guard mutants ${mutants.filter(m => m.guard).length}, detected ${mutants.filter(m => m.guard && DETECTED.has(m.status)).length}`)

  if (args.includes('--tests')) {
    const kills = new Map([...tests.values()].map(name => [name, { all: 0, unique: 0 }]))

    for (const m of mutants) {
      for (const name of m.killers) kills.get(name).all++
      if (m.killers.length === 1) kills.get(m.killers[0]).unique++
    }

    for (const [name, k] of [...kills].sort((x, y) => x[1].unique - y[1].unique || x[1].all - y[1].all)) {
      console.log(`${String(k.unique).padStart(4)} unique ${String(k.all).padStart(4)} all  ${name}`)
    }
  }

  if (args.includes('--survivors')) {
    for (const m of mutants.filter(m => m.status === 'Survived' || m.status === 'NoCoverage')) {
      console.log(`${m.status.padEnd(10)} ${m.guard ? 'GUARD ' : ''}${m.file}:${m.location.start.line} ${m.mutatorName} ${(m.replacement ?? '').replace(/\s+/g, ' ').slice(0, 80)}`)
    }
  }
}
