// @ts-nocheck
// Jest configuration used by Stryker. MUTATION_SUITE picks the layers: unit, e2e or all (default).
// Other git worktrees under .claude/ hold copies of the same packages; keep them out of the module map.
const ignored = ['<rootDir>/.claude/', '<rootDir>/.stryker-tmp/', '<rootDir>/reports/']
const absolute = ignored.map(p => p.replace('<rootDir>', import.meta.dirname))

const unit = (name) => ({
  displayName: `unit:${name}`,
  rootDir: `<rootDir>/packages/${name}`,
  testEnvironment: 'node',
  transform: {},
  testPathIgnorePatterns: ['/node_modules/', '/tests/integration/'],
  modulePathIgnorePatterns: absolute
})

const e2e = {
  displayName: 'e2e',
  rootDir: '<rootDir>/e2e',
  testEnvironment: 'node',
  transform: {},
  testMatch: ['<rootDir>/specs/**/*.e2e.test.js'],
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
