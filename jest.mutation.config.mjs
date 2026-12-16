// @ts-nocheck
// Jest configuration used by Stryker. MUTATION_SUITE picks the layers: unit, e2e or all (default).
// Other git worktrees under .claude/ hold copies of the same packages; keep them out of the module map.
const ignored = ['<rootDir>/.claude/', '<rootDir>/.stryker-tmp/', '<rootDir>/reports/']
const absolute = ignored.map(p => p.replace('<rootDir>', import.meta.dirname))

// Absolute paths throughout: Stryker resolves a nested <rootDir> against the top-level rootDir,
// so a project rooted at <rootDir>/packages/x would otherwise collect every test in the repo.
const unit = (name) => ({
  displayName: `unit:${name}`,
  rootDir: `${import.meta.dirname}/packages/${name}`,
  roots: [`${import.meta.dirname}/packages/${name}`],
  testEnvironment: 'node',
  transform: {},
  testPathIgnorePatterns: ['/node_modules/', '/tests/integration/'],
  modulePathIgnorePatterns: absolute
})

const e2e = {
  displayName: 'e2e',
  rootDir: `${import.meta.dirname}/e2e`,
  testEnvironment: 'node',
  transform: {},
  roots: [`${import.meta.dirname}/e2e/specs`],
  modulePathIgnorePatterns: absolute
}

const suites = {
  unit: [unit('wallet-evm-zama'), unit('protocol-swidge-zama')],
  e2e: [e2e]
}

const suite = process.env.MUTATION_SUITE ?? 'all'

export default {
  rootDir: import.meta.dirname,
  modulePathIgnorePatterns: ignored,
  testTimeout: 60_000,
  projects: suite === 'all' ? [...suites.unit, ...suites.e2e] : suites[suite]
}
