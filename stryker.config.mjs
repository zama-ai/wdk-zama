// @ts-nocheck
// Mutation testing over the published source of both packages: `npm run test:mutation`.
// MUTATION_SUITE (unit, e2e, all) picks the test layers; MUTATION_ALL_KILLERS=1 runs every covering
// test on each mutant instead of stopping at the first failure, to record unique kills.
// In place: the swidge package loads the wallet package through its workspace symlink,
// so a sandbox copy would leave the code the tests run unmutated.
export default {
  testRunner: 'jest',
  jest: { projectType: 'custom', configFile: 'jest.mutation.config.mjs', enableFindRelatedTests: false },
  testRunnerNodeArgs: ['--experimental-vm-modules'],
  mutate: ['packages/*/src/**/*.js'],
  coverageAnalysis: 'perTest',
  disableBail: process.env.MUTATION_ALL_KILLERS === '1',
  inPlace: true,
  reporters: ['json', 'clear-text', 'progress'],
  jsonReporter: { fileName: process.env.STRYKER_REPORT ?? 'reports/mutation/mutation.json' },
  clearTextReporter: { allowColor: false, logTests: false, reportScoreTable: true },
  concurrency: 6,
  // Added to 1.5x the measured test time. Unit tests run in milliseconds: MUTATION_TIMEOUT_MS=5000.
  timeoutMS: Number(process.env.MUTATION_TIMEOUT_MS ?? 30000)
}
