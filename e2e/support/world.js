// The world every e2e test runs in: a local chain with the cleartext FHEVM host stack and real
// ConfidentialWrapperV3 tokens, WDK wallets built the way an app builds them, and domain verbs to
// reach the states a test needs. Each test starts from the same snapshot and leaves nothing behind.
//
// Setup only goes through transitions production uses: tokens are minted with their public
// `mint`, shielded with the module itself, and the denylist is set by the wrapper owner.

import { afterAll, afterEach, beforeAll, beforeEach } from '@jest/globals'
import WDK from '@tetherto/wdk'
import { MemoryStorage } from '@zama-fhe/sdk'
import { hardhat } from '@zama-fhe/sdk/chains'
import WalletManagerEvmZama from '@zama-fhe/wdk-wallet-evm-zama'
import ZamaShieldProtocol from '@zama-fhe/wdk-protocol-swidge-zama'
import { BrowserProvider, Interface } from 'ethers'
import { readFileSync } from 'node:fs'

import { startAnvil } from './anvil.js'
import { FaultyRpc } from './rpc.js'

/** Anvil's mnemonic: its first accounts hold ETH for gas, and index 0 owns the token world. */
export const SEED = 'test test test test test test test test test test test junk'

const ACTOR_INDEX = Object.freeze({ operator: 0, alice: 1, bob: 2, carol: 3 })

export const TOKENS = Object.freeze(JSON.parse(readFileSync(new URL('../fixtures/deployments.json', import.meta.url), 'utf8')))

/** One USDT, cUSDT, TK1363 or cTK1363 in base units (6 decimals). */
export const ONE = 1_000_000n

/** One DAI in base units (18 decimals). Its wrapper keeps 6, so the wrap rate is 10^12. */
export const ONE_DAI = 10n ** 18n

const erc20 = new Interface(['function mint(address to, uint256 amount)'])
const wrapperAdmin = new Interface(['function blockUser(address user)'])

/**
 * Declares the world for the current test file: one node for the file, a fresh snapshot per test.
 *
 * @returns {World} The world, usable inside tests and hooks.
 */
export function useWorld () {
  const world = new World()

  beforeAll(() => world._boot())
  afterAll(() => world._shutdown())
  beforeEach(() => world._checkpoint())
  afterEach(() => world._rollback())

  return world
}

class World {
  /** The Zama chain definition of the local node: the SDK's `hardhat` preset plus the registry. */
  get chain () {
    return { ...hardhat, network: this.url, registryAddress: TOKENS.registry }
  }

  /**
   * The token pairs an app configures. USDT ships its metadata; the others leave it to the chain.
   *
   * @returns {import('@zama-fhe/wdk-wallet-evm-zama').TokenPair[]} The pairs.
   */
  get pairs () {
    return [
      { erc20: TOKENS.usdt, confidential: TOKENS.cusdt, symbol: 'USDT', confidentialSymbol: 'cUSDT', decimals: 6, confidentialDecimals: 6 },
      { erc20: TOKENS.erc1363, confidential: TOKENS.cerc1363 },
      { erc20: TOKENS.dai, confidential: TOKENS.cdai, decimals: 18, confidentialDecimals: 6 }
    ]
  }

  /**
   * A fresh Zama module configuration for the local node.
   *
   * @param {object} [overrides] - Options to set or replace.
   * @returns {object} The configuration.
   */
  zamaConfig (overrides = {}) {
    return { chain: this.chain, rpc: this.provider, relayer: 'cleartext', storage: new MemoryStorage(), pairs: this.pairs, ...overrides }
  }

  /**
   * A wallet user: a WDK instance with the Zama wallet and the Zama swidge protocol registered,
   * as an app sets them up, and the user's account.
   *
   * @param {'operator' | 'alice' | 'bob' | 'carol'} name - Who.
   * @param {object} [options] - Wallet options.
   * @param {object} [options.zama] - Zama module configuration (default: {@link zamaConfig}).
   * @param {object} [options.protocol] - Swidge protocol configuration (default: the Zama configuration).
   * @param {bigint} [options.transactionMaxFee] - WDK's per-transaction fee cap.
   * @param {import('@tetherto/wdk-policies').default} [options.policies] - Policies to govern the account with.
   * @param {unknown} [options.provider] - The account's RPC (default: the world's ethers provider).
   * @returns {Promise<Actor>} The actor.
   */
  async actor (name, { zama = this.zamaConfig(), protocol = zama, transactionMaxFee, policies, provider = this.provider } = {}) {
    const wdk = new WDK(SEED).registerWallet('ethereum', WalletManagerEvmZama, {
      provider,
      zama,
      ...(transactionMaxFee !== undefined ? { transactionMaxFee } : {})
    })

    wdk.registerProtocol('ethereum', 'zama', ZamaShieldProtocol, protocol)

    policies?.attach(wdk, 'ethereum')

    this._wdks.push(wdk)

    const account = await wdk.getAccount('ethereum', ACTOR_INDEX[name])

    return new Actor(this, name, account, await account.getAddress())
  }

  /** The owner of the token world: mints and administers the wrappers. */
  async operator () {
    return await this.actor('operator')
  }

  /**
   * Stops mining: new transactions stay in the mempool until {@link resumeMining}. anvil cannot
   * restore its mixed mining over RPC, so the world reboots after the test.
   */
  async pauseMining () {
    await this.rpc.request({ method: 'evm_setAutomine', params: [false] })
    await this.rpc.request({ method: 'evm_setIntervalMining', params: [0] })
    this._paused = true
  }

  /**
   * Mines what is pending, then a block every second until the test ends (anvil cannot restore
   * the 100 ms heartbeat over RPC).
   */
  async resumeMining () {
    await this.rpc.request({ method: 'evm_mine' })
    await this.rpc.request({ method: 'evm_setIntervalMining', params: [1] })
  }

  /**
   * Sends a transaction from an unlocked dev account without estimating it first, so it can
   * be mined and revert.
   *
   * @param {{ from: string, to: string, data: string, gas: bigint }} tx - The transaction.
   * @returns {Promise<string>} The hash, once mined.
   */
  async sendUnchecked ({ from, to, data, gas }) {
    const hash = await this.rpc.request({ method: 'eth_sendTransaction', params: [{ from, to, data, gas }] })

    await this.provider.waitForTransaction(hash)

    return hash
  }

  /**
   * Waits until the mempool holds `count` transactions and returns their hashes.
   *
   * @param {number} [count] - How many to wait for.
   * @returns {Promise<string[]>} The pending transaction hashes.
   */
  async pendingTransactions (count = 1) {
    for (let attempt = 0; attempt < 10_000; attempt++) {
      const { transactions } = await this.rpc.request({ method: 'eth_getBlockByNumber', params: ['pending', false] })

      if (transactions.length >= count) return transactions
    }

    throw new Error(`the mempool never held ${count} transaction(s)`)
  }

  /**
   * Makes the account's next transactions fail to reach the node after `afterTransactions`
   * successful ones, as if the app crashed or lost connectivity there.
   *
   * @param {number} afterTransactions - Transactions to let through first.
   */
  dropTransactionsAfter (afterTransactions) {
    this.rpc.refuse('eth_sendRawTransaction', { skip: afterTransactions })
  }

  /** @private */
  async _boot () {
    this._node = await startAnvil()
    this.url = this._node.url
    this.rpc = new FaultyRpc(this.url)
    this._wdks = []
  }

  /** @private */
  async _shutdown () {
    await this._node?.stop()
  }

  /** @private */
  async _checkpoint () {
    this._snapshot = await this.rpc.request({ method: 'evm_snapshot' })
    // An ethers provider over the faulty RPC, which both modules accept as their RPC. A new one
    // per test, so no polling state or cache crosses a revert. ethers polls every 4 s by default;
    // anvil mines in milliseconds, so poll fast and never serve cached results.
    this.provider = new BrowserProvider(this.rpc, hardhat.id, { staticNetwork: true, pollingInterval: 10, cacheTimeout: -1 })
  }

  /** @private */
  async _rollback () {
    this.rpc.heal()

    for (const wdk of this._wdks.splice(0)) wdk.dispose()

    this.provider.destroy()

    if (this._paused) {
      this._paused = false
      await this._shutdown()
      await this._boot()
    } else {
      await this.rpc.request({ method: 'evm_revert', params: [this._snapshot] })
    }
  }
}

class Actor {
  constructor (world, name, account, address) {
    this.world = world
    this.name = name
    this.account = account
    this.address = address
  }

  /** The Zama swidge protocol, as WDK builds it for this account. */
  get swidge () {
    return this.account.getSwidgeProtocol('zama')
  }

  /**
   * Mints test tokens through the token's public `mint`.
   *
   * @param {string} token - The ERC-20.
   * @param {bigint} amount - Base units.
   * @param {{ to?: string }} [options] - The recipient (default: this actor).
   */
  async mint (token, amount, { to = this.address } = {}) {
    const { hash } = await this.account.sendTransaction({ to: token, value: 0n, data: erc20.encodeFunctionData('mint', [to, amount]) })

    await this.account.waitForTransaction(hash)
  }

  /**
   * Mints and shields, leaving the actor with a confidential balance and a decrypt permit.
   *
   * @param {string} confidential - The confidential token.
   * @param {bigint} amount - Base units of the underlying ERC-20.
   */
  async holdConfidential (confidential, amount) {
    const pair = this.world.pairs.find(candidate => candidate.confidential === confidential)

    await this.mint(pair.erc20, amount)
    await this.account.waitForTransaction((await this.account.shield({ token: confidential, amount })).hash)
    await this.account.grantDecryptPermit([confidential])
  }

  /** The ERC-20 balance, as the wallet shows it. */
  async balanceOf (erc20) {
    return await this.account.getTokenBalance(erc20)
  }

  /** The decrypted confidential balance, as the wallet shows it. */
  async confidentialBalanceOf (confidential) {
    return await this.account.getConfidentialBalance(confidential)
  }

  /**
   * Adds a user to a wrapper's denylist. Only the operator owns the wrappers.
   *
   * @param {string} wrapper - The confidential token.
   * @param {string} user - The address to block.
   */
  async blockUser (wrapper, user) {
    const { hash } = await this.account.sendTransaction({ to: wrapper, value: 0n, data: wrapperAdmin.encodeFunctionData('blockUser', [user]) })

    await this.account.waitForTransaction(hash)
  }
}
