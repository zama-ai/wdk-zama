// The e2e suite: one local chain per file (support/world.js), so files run in parallel.
export default {
  testEnvironment: 'node',
  transform: {},
  testMatch: ['<rootDir>/specs/**/*.e2e.test.js'],
  testTimeout: 60_000
}
