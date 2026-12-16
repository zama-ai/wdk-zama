# Test audit

This file records how the test suite was pruned and rebuilt. The prune rule and the gates below
were committed before any mutation or refactor probe ran, so the results cannot shape the rule.

## Pre-registered prune rule

A unit test is deleted if **any** of these hold:

1. Its class is TAUTOLOGICAL, MOCK-TESTING-THE-MOCK or DUPLICATE.
2. It kills no mutant that no other test kills **and** it fails the refactor probe.

A test classed IMPLEMENTATION-COUPLED, WRONG LAYER, AD-HOC STUBS or FIXTURE MISUSE is rewritten
against the public interface, moved to the e2e layer, or deleted when an e2e scenario covers the
same behaviour.

A refusal, guard or invariant test is never deleted unless an e2e or invariant test is shown to
kill the same mutants.

## Pre-registered gates

The prune is rolled back if any of these fail after it:

| Gate | Measure |
| --- | --- |
| Mutation score | Score of the final suite (remaining unit + e2e) ≥ score of the original unit suite − 2 points. Same mutators, same files (`packages/*/src/**`). |
| Story coverage | Stories covered by an e2e test do not go down. |
| Guards | Every mutant in a refusal or guard branch that the original suite killed is still killed. |
| Unit-layer cost | Runtime and line count of the unit layer go down. The e2e layer is new and reported separately. |

## Definitions

- **Unique kill:** a mutant killed by exactly one test.
- **Refactor probe:** behaviour-preserving source changes (renames of private members, inlined
  helpers, swapped internal implementations, reordered independent calls). A test that fails under
  a probe is implementation-coupled.
- **Guard:** a branch that refuses input or state (throws `ValueError`, `UnsupportedRouteError`,
  `AccountRequiredError`, `PermitRequiredError`, `UnsupportedAccountError`,
  `MaximumFeeExceededError`, `FeePriceRequiredError`, `NoSuchElementError`, or a `ZamaWdkError`
  for a bad configuration).

## Scorecard

Measured on the fixed source (commit f94613e onwards), with Stryker 10.1.1 over `packages/*/src/**`
(1,047 mutants). "Before" is the original unit suite. "After" is the remaining unit tests plus the
e2e suite. Reports: `npm run test:mutation`, then `node e2e/scripts/mutation-report.mjs`.

An earlier baseline of 84.46% is not used: in that run the unit projects also collected e2e specs
(a nested `<rootDir>` resolved to the repo root, fixed in bcfb47c), so e2e tests killed some of its
mutants. 78.76% is the original unit suite alone.

### Tests per class

| Class | Before | After |
| --- | ---: | ---: |
| KEEP | 21 | 21 |
| AD-HOC STUBS | 53 | 0 |
| MOCK-TESTING-THE-MOCK | 16 | 0 |
| DUPLICATE | 15 | 0 |
| TAUTOLOGICAL | 13 | 0 |
| IMPLEMENTATION-COUPLED | 11 | 1 |
| WRONG LAYER | 1 | 0 |
| **Unit tests** | **130** | **22** |
| e2e tests (one per story) | 0 | 65 |

The remaining IMPLEMENTATION-COUPLED test (`getSharedZamaSdk shares one context per account and
config object`) stays because it has 7 unique kills. It is also a design smell: whether two
accounts share one SDK context cannot be seen through the public interface.

The deleted unit tests are replaced by e2e stories. Every behaviour they covered has a story in
[`STORIES.md`](STORIES.md); the mutants only they killed are listed under "Residual mutants".

### Gates

| Gate | Before | After | Result |
| --- | --- | --- | --- |
| Mutation score | 78.76% (823/1045) | 81.76% (856/1047) | Pass (+3.0 points) |
| Story coverage | 0 stories | 65 covered, 2 backlog, 1 not testable end to end | Pass |
| Guard mutants detected | 219 of 282 | 237 of 282 | Pass, with 2 equivalent mutants (below) |
| Unit runtime | about 1.5 s (130 tests) | about 0.7 s (22 tests) | Pass |
| Unit test lines | 1,510 | 345 | Pass |

The e2e suite runs 65 stories in 2 to 4.5 s on a laptop, in CI on every PR.

Guard mutants that the original suite detected and the final suite does not:

| Mutant | Why it is equivalent |
| --- | --- |
| `wallet-account-evm-zama.js:187`, `grantPermit` call removed | `@zama-fhe/sdk` 3.9 signs the missing permit inside `balanceOf`. @story:W1.3 checks that a permit exists after an `autoGrant` read, and the mutant passes it. The old unit test only saw the difference through a mocked SDK. |
| `zama-shield-protocol.js:385`, `receipt.status === 0` made false | A reverted transaction emits no logs, so the `!unwrapLog` check refuses it anyway (@story:S3.8). The old unit test "detected" it with a stubbed receipt that was reverted and had logs, which a chain cannot produce. |

### Refactor probe

| Probe | Unit tests failing (before) | e2e tests failing |
| --- | ---: | ---: |
| R1 rename the private `_getZama` | 39 | 0 |
| R2 split `adapter/chain.js` into two modules | 0 | 0 |
| R3 swap the shared-context cache for another structure | 0 | 0 |
| R4 reorder the independent reads in `quoteSwidge` | 0 | 0 |
| R5 rename the private `_zamaConfig` | 4 | 0 |

All 43 tests that failed a probe are deleted.

### Unique kills per remaining unit test

From the final run with every killing test recorded (`MUTATION_ALL_KILLERS=1`).

| Unique | Test |
| ---: | --- |
| 19 | create-zama-sdk: resolveRelayer accepts relayer objects, factories and the cleartext name |
| 7 | create-zama-sdk: getSharedZamaSdk shares one context per account and config object |
| 3 | create-zama-sdk: resolveChain resolves presets by detected chain id when omitted |
| 2 | create-zama-sdk: toRelayerNetwork rejects unsupported values |
| 2 | create-zama-sdk: buildEthersProvider / pickRpc builds a JsonRpcProvider from a url |
| 2 | errors: toWdkError falls back to a generic message for other SDK codes |
| 1 | create-zama-sdk: resolveChain accepts a full chain object and rejects unknown names |
| 1 | create-zama-sdk: createZamaSdk throws without any rpc |
| 1 | errors: toWdkError maps an insufficient balance without amounts |
| 1 | errors: toWdkError returns unrelated errors unchanged |
| 0 | swidge-id: round-trip and 6 refusals (invariant and refusal tests, kept by the rule) |
| 0 | typed-data: permit V1 and V2 sign exactly like viem (contract tests, kept by the rule) |
| 0 | errors: returns WDK errors found in the cause chain (invariant I1) |
| 0 | tokens: normalizes addresses and deduplicates (pure model) |
| 0 | create-zama-sdk: isWritableAccount requires getAddress, signTypedData and sendTransaction (guard) |

In that run, 17 of the 64 e2e stories had no unique kill. They stay: a story test is the acceptance check for
its story, and the story-coverage gate counts it.

### Surviving mutants

163 survive and 28 have no coverage. Each group has the test that will close it:

| Group | Where | Closing test |
| --- | --- | --- |
| Error messages and names (about 60) | `errors.js`, the `throw` strings in every module | Assert the exact message and `name` in the one refusal test per row of [`INVARIANTS.md`](INVARIANTS.md). C1.5–C1.7, C1.11, W4.5 and S3.8 already do. |
| Mainnet and Sepolia constants (12) | `adapter/chain.js:33-35`, `tokens.js:37-53` | A contract test that reads the confidential-token registry on Sepolia and mainnet and checks the default pairs against it. A local chain cannot reach these. |
| SDK options passed through (10) | `create-zama-sdk.js:181-196` | An e2e story per option that changes something visible: `onEvent` receives events, `logger` receives log lines, `permitTtlDays` sets the permit expiry. |
| Fee accounting (9) | `wallet-account-evm-zama.js:300-344`, `zama-shield-protocol.js:231,259`, `wdk-signer.js:128-166` | Invariant: a reported fee equals the sum of `gasUsed × effectiveGasPrice` of the receipts it names. One e2e test per operation. |
| Boundaries of refusals (about 25) | `zama-shield-protocol.js:164-208,505-610,663,781-797`, `wallet-account-evm-zama.js:502-524`, `swidge-id.js` | Boundary cases in the existing refusal stories: the fee exactly at the cap, `minAmountOut` equal to the amount, an id or hash with extra characters. |
| Recovery paths (about 15) | `zama-shield-protocol.js:405-412,683-714`, `wallet-account-evm-zama.js:387,409,471` | Fault-injection verbs: a log query that fails, a finalize that races another finalize. |
| Runtime detection (4) | `create-zama-sdk.js:87,108,116` | Not testable in Node. A browser smoke test of the demo app (backlog D1.1). |
| Equivalent (3) | `wallet-account-evm-zama.js:187`, `zama-shield-protocol.js:385,593` | None: no user-visible difference. |

## Checks in CI

| Finding | Check |
| --- | --- |
| Module mocks of in-repo code | `jest/no-restricted-jest-methods` bans `jest.mock`, `unstable_mockModule`, `doMock`, `setMock` (`npm run lint:tests`) |
| Tests that set, spy on or read private `_` members | `no-restricted-syntax` rules in `.eslintrc.tests.cjs` |
| Snapshots, `toBeDefined`, `not.toThrow` | `jest/no-restricted-matchers` |
| Tests without a reachable assertion | `jest/expect-expect`, `jest/no-conditional-expect`, `jest/no-standalone-expect` |
| Real timers and network | `useFakeTimers` banned, `setTimeout`, `setInterval` and `fetch` banned outside `e2e/support` |
| e2e tests without a story, stories without a test | `npm run check:stories -w e2e` |
| Hermetic e2e | The suite runs on a local anvil loaded from `e2e/fixtures/anvil-state.json`, with no network access |
