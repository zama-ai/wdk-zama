# e2e suite

The main test layer. Each test is one acceptance criterion of [`STORIES.md`](STORIES.md), run as a user of the modules would run it: a WDK instance with both modules registered, against a real chain, through the public interface. The tests assert what the user gets back: results, errors and balances.

```bash
npm test -w e2e                 # the whole suite, files in parallel
npm run check:stories -w e2e    # every test has one story, every covered story one test
```

You need `anvil` from [Foundry](https://getfoundry.sh), at the version in `.github/workflows/ci.yml`.

## The world

Each test file boots its own anvil from [`fixtures/anvil-state.json`](fixtures/anvil-state.json), on a free port. Each test runs in a snapshot and is reverted after it, so tests share no state and can run in any order.

The state holds:

- the cleartext FHEVM host stack of `@zama-fhe/sdk` at the addresses of its `hardhat` preset (chain 31337). The SDK's `cleartext` relayer runs the real encrypt, decrypt and unwrap flows against it, without a coprocessor or a relayer service.
- the token world of [`fixtures/deployments.json`](fixtures/deployments.json): USDT (6 decimals) with cUSDT, an ERC-1363 token with its wrapper, and DAI (18 decimals) with cDAI at rate 10^12. The wrappers are `ConfidentialWrapperV3`, as on mainnet and Sepolia. A wrappers registry knows USDT and the ERC-1363 token, but not DAI.

`support/world.js` gives the domain verbs the specs use:

| Verb | What it does |
|------|--------------|
| `world.actor(name, options)` | A WDK instance with both modules, and the account of `operator`, `alice`, `bob` or `carol`. Options: the Zama config, a fee cap, an RPC, WDK policies. |
| `actor.mint`, `actor.holdConfidential` | Give an actor tokens, through the tokens' public `mint` and a real shield. |
| `actor.balanceOf`, `actor.confidentialBalanceOf` | Read what the user would see. |
| `operator.blockUser(wrapper, user)` | Put a user on a wrapper's denylist. |
| `world.pauseMining`, `world.resumeMining`, `world.pendingTransactions` | Hold transactions in the mempool. |
| `world.rpc.refuse(method, { skip, times })`, `world.dropTransactionsAfter(n)` | Fault injection: the node refuses a method, or transactions stop reaching it. |
| `world.sendUnchecked(tx)` | Mine a transaction that reverts. |

The chain mines each transaction at once and an empty block every 100 ms, as a live chain does.

## Rebuilding the state

The state is generated. Rebuild it after a change to `@zama-fhe/sdk`'s host contracts or to [`fixtures/contracts/DeployWorld.s.sol`](fixtures/contracts/DeployWorld.s.sol):

```bash
e2e/fixtures/build-state.sh [path to a zama-ai/sdk checkout at SDK_TAG]
```

Without an argument the script clones `zama-ai/sdk` at `SDK_TAG` and builds it. It writes `anvil-state.json` and `deployments.json`.

## Other documents

- [`STORIES.md`](STORIES.md): the user stories and their acceptance criteria.
- [`INVARIANTS.md`](INVARIANTS.md): the invariants and refusals, each with its one test.
- [`AUDIT.md`](AUDIT.md): the audit of the unit tests, the prune rule and the scorecard.
