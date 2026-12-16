// Rules for test code, on top of `standard`. Run with `npm run lint:tests`.
// Each rule turns a finding of the test audit (e2e/AUDIT.md) into a check.

const PROTECTED_MEMBER = '/^_/'

module.exports = {
  root: true,
  parserOptions: { ecmaVersion: 2024, sourceType: 'module' },
  env: { node: true, es2024: true },
  plugins: ['jest'],
  rules: {
    // Every test asserts something reachable.
    'jest/expect-expect': ['error', { assertFunctionNames: ['expect'] }],
    'jest/valid-expect': 'error',
    'jest/no-conditional-expect': 'error',
    'jest/no-standalone-expect': 'error',
    'jest/no-identical-title': 'error',
    'jest/no-focused-tests': 'error',
    'jest/no-disabled-tests': 'error',

    // No module mocks: test the repo's modules through their public interface, against the
    // world fixtures (e2e/support), not against hand-written stand-ins for its own code.
    'jest/no-restricted-jest-methods': ['error', {
      mock: 'Do not mock modules. Use the e2e world (e2e/support/world.js) or test the public interface.',
      unstable_mockModule: 'Do not mock modules. Use the e2e world (e2e/support/world.js) or test the public interface.',
      doMock: 'Do not mock modules.',
      setMock: 'Do not mock modules.',
      useFakeTimers: 'Do not depend on time. Drive the state you need through the world verbs.'
    }],

    // Assertions that check nothing, or freeze incidental output.
    'jest/no-restricted-matchers': ['error', {
      toBeDefined: 'Assert the value the user sees, not that there is one.',
      toMatchSnapshot: 'Do not snapshot. Assert the behaviour.',
      toMatchInlineSnapshot: 'Do not snapshot. Assert the behaviour.',
      toThrowErrorMatchingSnapshot: 'Do not snapshot. Assert the error class.',
      'not.toThrow': 'Assert the result of the call instead.'
    }],

    'no-restricted-syntax': ['error',
      {
        selector: `AssignmentExpression > MemberExpression.left[property.name=${PROTECTED_MEMBER}]`,
        message: 'Do not replace protected members (`_x`) in tests: that tests the stand-in, not the code.'
      },
      {
        selector: `CallExpression[callee.property.name='spyOn'] > Literal[value=${PROTECTED_MEMBER}]`,
        message: 'Do not spy on protected members (`_x`): assert the public result.'
      },
      {
        selector: `MemberExpression[object.type!='ThisExpression'][property.name=${PROTECTED_MEMBER}]`,
        message: 'Do not read protected members (`_x`) in tests: assert through the public interface.'
      }
    ],

    // No real time and no network: the world is local and mines on its own.
    'no-restricted-globals': ['error',
      { name: 'setTimeout', message: 'Do not wait on real time. Wait on a state through a world verb.' },
      { name: 'setInterval', message: 'Do not wait on real time.' },
      { name: 'fetch', message: 'No network in tests. Only e2e/support/rpc.js talks to the local node.' }
    ]
  },
  overrides: [
    {
      // The world's own transport to its local node, and its own private state.
      files: ['e2e/support/**/*.js'],
      rules: {
        'no-restricted-globals': ['error',
          { name: 'setTimeout', message: 'Do not wait on real time.' },
          { name: 'setInterval', message: 'Do not wait on real time.' }
        ],
        'no-restricted-syntax': 'off'
      }
    },
    {
      files: ['e2e/support/rpc.js'],
      rules: { 'no-restricted-globals': 'off' }
    }
  ]
}
