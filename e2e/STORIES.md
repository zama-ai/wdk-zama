# User stories

The user is a wallet developer who adds confidential USD₮ to a WDK wallet, and through them the
wallet's end user. Each acceptance criterion has an ID. Exactly one e2e test carries each covered
ID in its title as `@story:<ID>`; `npm run check:stories -w e2e` fails the build when a covered
criterion has no test, a test has no tag, or a tag names a criterion that is not covered.

Status: `covered` (an e2e test runs it on every PR), `backlog` (not yet tested), `not-e2e`
(cannot run in the local world; the reason is given).

## Setup

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| C1.1 | Registering `WalletManagerEvmZama` with WDK gives Zama accounts at the same addresses a plain EVM wallet derives. | covered |
| C1.2 | A named signer gives a Zama account that reads its confidential balance. The manager hands out the same account each time, and refuses to derive from a private-key signer with `InvalidSignerError`. | covered |
| C1.3 | Accounts built directly, from a private key or from a seed with or without a path, read their confidential balance. | covered |
| C1.4 | The RPC can be a url, an EIP-1193 provider or an ethers provider: each one shields and decrypts. | covered |
| C1.5 | With `chain` omitted on an RPC that is not a known Zama chain, the error names the chain id and asks for the `chain` option. | covered |
| C1.6 | An RPC on another chain than the `chain` option is refused, naming both chains. | covered |
| C1.7 | An unknown relayer is refused, naming it. | covered |
| C1.8 | An ERC-4337 smart account is refused with `UnsupportedAccountError` before any network call. | covered |
| C1.9 | When the RPC is down on first use, the call fails, and the next call after the RPC recovers succeeds. | covered |
| C1.10 | `rpc` in the Zama configuration takes precedence over the account's provider. | covered |
| C1.11 | An unknown chain name is refused, and the error names it. | covered |

## Confidential balance

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| W1.1 | Without a decrypt permit, reading a confidential balance throws a user-actionable `PermitRequiredError` and signs nothing. | covered |
| W1.2 | With a permit, the decrypted balance equals the amount shielded. | covered |
| W1.3 | `autoGrant` signs a permit on the fly and returns the balance. | covered |
| W1.4 | `hasDecryptPermit` is true after `grantDecryptPermit` and false after `revokeDecryptPermits`; reads then need a permit again. | covered |
| W1.5 | `getTokenBalance` and `getTokenBalances` refuse a known confidential token with `UnsupportedTokenError` and still read plain ERC-20s. | covered |
| W1.6 | After the account is disposed, a confidential read fails with a `ZamaWdkError`. | covered |
| W1.7 | An invalid token address is refused with `ValueError`. | covered |

## Shield

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| W2.1 | Shielding a plain ERC-20 sends approve then wrap: the result has `hash`, `approvalHash` and a fee; the ERC-20 balance drops and the confidential balance rises by the amount. | covered |
| W2.2 | Shielding an ERC-1363 token takes one transaction and has no `approvalHash`. | covered |
| W2.3 | Shielding more than the ERC-20 balance fails with a user-actionable `ZamaWdkError` whose message has no amount, and moves nothing. | covered |
| W2.4 | A non-positive or non-integer amount is refused with `ValueError` before any transaction. | covered |
| W2.5 | When a transaction costs more than WDK's `transactionMaxFee`, `MaximumFeeExceededError` reaches the caller unchanged. | covered |

## Confidential transfer

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| W3.1 | A confidential transfer moves the amount from the sender's decrypted balance to the recipient's, and returns a hash and fee. | covered |
| W3.2 | Transferring more than the confidential balance fails with a user-actionable `ZamaWdkError` and sends nothing. | covered |
| W3.3 | An invalid recipient or amount is refused with `ValueError`. | covered |
| W3.4 | The transfer quote is the configured gas estimate at the node's max fee per gas. | covered |
| W3.5 | A sender on the wrapper's denylist cannot transfer: a non-actionable `ZamaWdkError`, and balances stay. | covered |

## Unshield

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| W4.1 | Unshield runs unwrap then finalize, fires `onUnwrapSubmitted`, `onFinalizing`, `onFinalizeSubmitted` in order, and returns the ERC-20 to the wallet. | covered |
| W4.2 | When the finalize cannot be sent, unshield throws a user-actionable `UnshieldPendingError` with the unwrap hash; `getPendingUnshield` returns it and `resumeUnshield` delivers the funds. | covered |
| W4.3 | Resuming an unshield that is already finalized returns `{ finalizeHash: null, fee: 0n }`. | covered |
| W4.4 | Unshielding more than the confidential balance fails with a user-actionable `ZamaWdkError`, not `UnshieldPendingError`. | covered |
| W4.5 | `resumeUnshield` refuses a malformed hash with `ValueError`. | covered |

## Wrapper discovery

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| W5.1 | With no `pairs` option at all, the on-chain registry answers for a registered ERC-20. | covered |
| W5.2 | An ERC-20 the registry does not know falls back to the configured pairs. | covered |
| W5.3 | An ERC-20 nobody knows gives `null`. | covered |
| W5.4 | On a chain without a registry, the configured pairs still answer. | covered |

## Governance

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| W6.1 | A WDK policy (`@tetherto/wdk-policies`) that denies a confidential operation refuses it with `PolicyViolationError` and moves nothing; calls the policy allows go through. | covered |
| W6.2 | Under WDK policies, a swidge protocol registered on the governed account itself quotes without the account's protected members, and a policy that denies `swidge` refuses it with `PolicyViolationError`, moving nothing. | covered |

## Swap screen: quotes

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| S1.1 | A shield quote at rate 1 gives `toTokenAmount = toTokenAmountMin = fromTokenAmount`, one network fee in the native token (zero address, not included), 30 s and no price impact. The WDK swap interface quotes the same amounts. | covered |
| S1.2 | A quote charges the configured gas of each phase at the node's max fee per gas: approve and wrap for a shield, unwrap and finalize for an unshield. An unshield takes 90 s, a shield 30 s. | covered |
| S1.3 | At rate 10^12, exact-in and exact-out quotes in both directions report amounts the wrapper actually moves; a shield of less than one confidential unit is refused with `ValueError`. | covered |
| S1.4 | Same-token, unknown-pair and cross-chain routes are refused with `UnsupportedRouteError`; `quoteSwap` reports them as `SwapError`. | covered |
| S1.5 | Bad addresses, missing or double amounts, non-positive amounts, `minAmountOut` above the output and a recipient other than the account are refused with `ValueError`. | covered |
| S1.6 | A protocol without an account quotes. | covered |
| S1.7 | Token addresses match in any letter case. | covered |

## Swap screen: execution

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| S2.1 | A shield through `swidge` returns an id `31337:shield:<hash>`, approval and source transactions, and moves the balances. | covered |
| S2.2 | An unshield through `swidge` returns source and destination transactions and returns the ERC-20. | covered |
| S2.3 | `swap` (the WDK swap interface) shields. | covered |
| S2.4 | A protocol without a signing account refuses to execute with `AccountRequiredError`. | covered |
| S2.5 | `maxNetworkFeeBps` without `nativeTokenPrice` is refused with `FeePriceRequiredError`. | covered |
| S2.6 | A network fee above `maxNetworkFeeBps` is refused with `MaximumFeeExceededError` and sends nothing; a per-call cap overrides the configured one. | covered |
| S2.7 | At rate 10^12, the executed shield reports the amount that left the wallet. | covered |
| S2.8 | An unshield through swidge that fails before the unwrap (amount above the confidential balance) throws a user-actionable `ZamaWdkError` and moves nothing. | covered |

## Swap screen: status and recovery

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| S3.1 | A shield id reports `pending` while its transaction waits in the mempool, then `completed`. | covered |
| S3.2 | A completed unshield id reports `completed` with source and destination transactions. | covered |
| S3.3 | An unshield interrupted after the unwrap reports `action-required`; `resumeSwidge` from a new protocol instance completes it with the amounts, and the status becomes `completed`. | covered |
| S3.4 | `resumeSwidge` on an unshield that is already finalized returns the destination transaction and a zero fee. | covered |
| S3.5 | A reverted transaction, and an unshield id whose transaction requested no unwrap, report `failed`. | covered |
| S3.6 | An unknown hash is refused with `NoSuchElementError`; a malformed id or an id of another chain with `ValueError`. | covered |
| S3.7 | When the RPC cannot serve logs, a finalized unshield still reports `completed`, without the destination transaction. | covered |
| S3.8 | `resumeSwidge` refuses a shield id, another chain's id, an unmined transaction, a reverted transaction or one that requested no unwrap, and a protocol without a signing account. | covered |

## Swap screen: discovery and lifecycle

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| S4.1 | `getSupportedChains` returns the configured chain. | covered |
| S4.2 | `getSupportedTokens` returns both sides of every pair, reads missing symbols and decimals from the chain, and filters by `fromToken` and chain. | covered |
| S5.1 | Disposing the protocol leaves the account usable, and the protocol works again on its next call. | covered |

## Demo app

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| D1.1 | The browser demo connects a wallet and shows the decrypted cUSD₮ balance. | backlog |
| D1.2 | The browser demo shields, transfers and unshields. | backlog |

## Live networks

| ID | Acceptance criterion | Status |
| --- | --- | --- |
| L1.1 | The flows above work against the Zama relayer and KMS on Sepolia. | not-e2e: needs a funded key and the live relayer; run manually with `npm run test:integration`. |
