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
