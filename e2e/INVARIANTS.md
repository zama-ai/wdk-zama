# Invariants and refusals

Each invariant and each refusal has exactly one result-level test. The test uses the public interface (the WDK account, the swidge protocol, the exported helpers), never the internals. Most tests are e2e specs against the local chain, tagged with the story they also cover. A few invariants are about pure functions, and their test is a unit test next to the code.

## Invariants

| ID | Invariant | Test |
|----|-----------|------|
| I1 | An error that reaches the caller never contains an amount, a balance or an encrypted handle. | `packages/wallet-evm-zama/tests/errors.test.js` (SDK errors whose messages carry amounts and handles), `e2e/specs/shield.e2e.test.js` @story:W2.3 (real chain) |
| I2 | A `WdkError` raised by WDK or its middleware reaches the caller unchanged: same class, same instance. | `e2e/specs/shield.e2e.test.js` @story:W2.5 |
| I3 | A refused or failed operation moves no funds. | @story:W2.3, W3.2, W3.5, W4.4, S2.5, S2.6, W6.1: each asserts the balances after the refusal |
| I4 | A shield reports the amount that left the wallet, and the confidential amount equals it divided by the rate. | @story:S1.3 (quote), @story:S2.7 (executed, rate 10^12) |
| I5 | An unshield that stopped after its unwrap can always be finished, by the same or a new protocol instance, from its id alone. Finishing it again is a no-op that costs nothing. | @story:W4.2, W4.3, S3.3, S3.4 |
| I6 | `decodeSwidgeId(encodeSwidgeId(x))` returns `x` (hash lower-cased), and every other value is refused. | `packages/protocol-swidge-zama/tests/swidge-id.test.js` |
| I7 | Typed data is signed exactly as viem signs it. | `packages/wallet-evm-zama/tests/adapter/typed-data.test.js` (contract test against viem) |
| I8 | Token addresses match in any letter case, and a later pair overrides an earlier pair for the same token. | @story:S1.7, `packages/wallet-evm-zama/tests/tokens.test.js` |
| I9 | A setup that failed does not stay failed: the next call starts over. | @story:C1.9 |
| I10 | A swidge id never names a chain other than the configured one. | @story:S3.6 |

## Refusals and guards

| Refusal | Error | Test |
|---------|-------|------|
| An ERC-4337 smart account | `UnsupportedAccountError` | @story:C1.8 |
| No `chain` option on an RPC that is not a known Zama chain | `ZamaWdkError` | @story:C1.5 |
| The RPC is on another chain than the `chain` option | `ZamaWdkError` | @story:C1.6 |
| An unknown relayer | `ZamaWdkError` | @story:C1.7 |
| An unknown chain name | `ZamaWdkError` | @story:C1.11 |
| Account derivation from a signer that cannot derive (private key) | `InvalidSignerError` | @story:C1.2 |
| A decrypt without a permit | `PermitRequiredError` | @story:W1.1 |
| A plaintext balance read of a confidential token | `UnsupportedTokenError` | @story:W1.5 |
| A use of a disposed account | `ZamaWdkError` | @story:W1.6 |
| An invalid token address | `ValueError` | @story:W1.7 |
| A non-positive or non-integer amount | `ValueError` | @story:W2.4 |
| An amount above the balance (shield, transfer, unshield, unshield through swidge) | `ZamaWdkError`, user-actionable | @story:W2.3, W3.2, W4.4, S2.8 |
| An invalid recipient | `ValueError` | @story:W3.3 |
| A sender on the wrapper's denylist | `ZamaWdkError`, not user-actionable | @story:W3.5 |
| A malformed unwrap hash | `ValueError` | @story:W4.5 |
| A WDK policy denial | `PolicyViolationError` | @story:W6.1 |
| A route other than shield or unshield of a configured pair | `UnsupportedRouteError` / `SwapError` | @story:S1.4 |
| Invalid quote options (amounts, `minAmountOut`, recipient) | `ValueError` | @story:S1.5 |
| A shield of less than one confidential unit | `ValueError` | @story:S1.3 |
| An execution without a signing account | `AccountRequiredError` | @story:S2.4 |
| A network fee cap without a native token price | `FeePriceRequiredError` | @story:S2.5 |
| A network fee above the cap | `MaximumFeeExceededError` | @story:S2.6 |
| An unknown, malformed or foreign swidge id | `NoSuchElementError` / `ValueError` | @story:S3.6 |
| A resume of a shield, a foreign id, an unmined or failed transaction, or without an account | `ValueError` / `NoSuchElementError` / `AccountRequiredError` | @story:S3.8 |
