import { describe, expect, test } from '@jest/globals'
import WalletManagerEvm from '@tetherto/wdk-wallet-evm'
import { PrivateKeySignerEvm } from '@tetherto/wdk-wallet-evm/signers'
import { WalletAccountEvmErc4337 } from '@tetherto/wdk-wallet-evm-erc-4337'
import WalletManagerEvmZama, { WalletAccountEvmZama, UnsupportedAccountError, ZamaWdkError } from '@zama-fhe/wdk-wallet-evm-zama'
import ZamaShieldProtocol from '@zama-fhe/wdk-protocol-swidge-zama'
import { BrowserProvider, JsonRpcProvider } from 'ethers'

import { FaultyRpc } from '../support/rpc.js'
import { ONE, SEED, TOKENS, useWorld } from '../support/world.js'

const world = useWorld()

// Anvil account #1: the private key of alice (index 1 of SEED).
const ALICE_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'

describe('setting up a confidential wallet', () => {
  test('@story:C1.1 WDK gives Zama accounts at the addresses a plain EVM wallet derives', async () => {
    const plain = new WalletManagerEvm(SEED, { provider: world.provider })

    for (const name of ['operator', 'alice', 'bob']) {
      const actor = await world.actor(name)
      const index = { operator: 0, alice: 1, bob: 2 }[name]

      expect(actor.address).toBe(await (await plain.getAccount(index)).getAddress())
      await expect(actor.account.getConfidentialTokenFor(TOKENS.usdt)).resolves.toBe(TOKENS.cusdt)
    }

    plain.dispose()
  })

  test('@story:C1.2 a named signer gives a Zama account that reads its confidential balance', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, 2n * ONE)

    const manager = new WalletManagerEvmZama(SEED, { provider: world.provider, zama: world.zamaConfig() })

    manager.addSigner('treasury', new PrivateKeySignerEvm(ALICE_KEY))

    const treasury = await manager.getAccount('treasury')

    await expect(treasury.getConfidentialBalance(TOKENS.cusdt, { autoGrant: true })).resolves.toBe(2n * ONE)

    manager.dispose()
  })

  test('@story:C1.3 a private-key account reads its confidential balance', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, 3n * ONE)

    const account = WalletAccountEvmZama.fromPrivateKey(ALICE_KEY, { provider: world.provider, zama: world.zamaConfig() })

    await expect(account.getConfidentialBalance(TOKENS.cusdt, { autoGrant: true })).resolves.toBe(3n * ONE)

    account.dispose()
  })

  test('@story:C1.4 the RPC can be a url, an EIP-1193 provider or an ethers provider', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, 4n * ONE)

    const ethersProvider = new JsonRpcProvider(world.url, 31337, { staticNetwork: true })

    for (const rpc of [world.url, new FaultyRpc(world.url), ethersProvider]) {
      const user = await world.actor('alice', { provider: rpc, zama: world.zamaConfig({ rpc }) })

      await expect(user.account.getConfidentialBalance(TOKENS.cusdt, { autoGrant: true })).resolves.toBe(4n * ONE)
    }

    ethersProvider.destroy()
  })

  test('@story:C1.5 with chain omitted, a non-Zama RPC asks for the chain option', async () => {
    const alice = await world.actor('alice', { zama: world.zamaConfig({ chain: undefined }) })

    const error = await alice.account.grantDecryptPermit([TOKENS.cusdt]).catch(e => e)

    expect(error).toBeInstanceOf(ZamaWdkError)
    expect(error.message).toMatch(/"chain" option/)
  })

  test('@story:C1.6 an RPC on another chain than the configured one is refused', async () => {
    const alice = await world.actor('alice', { zama: world.zamaConfig({ chain: 'sepolia' }) })

    await expect(alice.account.grantDecryptPermit([TOKENS.cusdt])).rejects.toThrow(ZamaWdkError)
  })

  test('@story:C1.7 an unknown relayer is refused', async () => {
    const alice = await world.actor('alice', { zama: world.zamaConfig({ relayer: 'carrier-pigeon' }) })

    await expect(alice.account.grantDecryptPermit([TOKENS.cusdt])).rejects.toThrow(ZamaWdkError)
  })

  test('@story:C1.8 an ERC-4337 smart account is refused', async () => {
    const smartAccount = new WalletAccountEvmErc4337(SEED, "0'/0/1", {
      chainId: 31337,
      provider: world.url,
      bundlerUrl: world.url,
      safeModulesVersion: '0.3.0'
    })

    const protocol = new ZamaShieldProtocol(smartAccount, world.zamaConfig())

    await expect(protocol.quoteSwidge({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, fromTokenAmount: ONE })).rejects.toBeInstanceOf(UnsupportedAccountError)

    smartAccount.dispose()
  })

  test('@story:C1.9 a setup that failed while the RPC was down succeeds once it recovers', async () => {
    const alice = await world.actor('alice')

    world.rpc.refuse('eth_chainId', { times: 1 })

    await expect(alice.account.grantDecryptPermit([TOKENS.cusdt])).rejects.toThrow()
    await expect(alice.account.grantDecryptPermit([TOKENS.cusdt])).resolves.toBeUndefined()
    await expect(alice.account.hasDecryptPermit([TOKENS.cusdt])).resolves.toBe(true)
  })

  test('@story:C1.10 the Zama rpc option takes precedence over the account provider', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, ONE)

    const dead = new FaultyRpc(world.url)

    dead.refuse('eth_chainId')
    dead.refuse('eth_call')

    const user = await world.actor('alice', { provider: new BrowserProvider(dead, 31337), zama: world.zamaConfig() })

    await expect(user.account.getConfidentialBalance(TOKENS.cusdt, { autoGrant: true })).resolves.toBe(ONE)
  })
})
