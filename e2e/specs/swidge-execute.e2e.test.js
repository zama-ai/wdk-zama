import { describe, expect, test } from '@jest/globals'
import ZamaShieldProtocol, { AccountRequiredError, FeePriceRequiredError, MaximumFeeExceededError } from '@zama-fhe/wdk-protocol-swidge-zama'
import { ZamaWdkError } from '@zama-fhe/wdk-wallet-evm-zama'

import { ONE, ONE_DAI, TOKENS, useWorld } from '../support/world.js'

const world = useWorld()

const HASH = /^0x[0-9a-f]{64}$/

// Source-token units per ETH. A shield costs about 0.0006 ETH locally, so about 2 USDT: far above
// 1 bp of 1 USDT and far below 100% of 1,000 USDT.
const NATIVE_TOKEN_PRICE = 3_000

describe('executing a shield or unshield', () => {
  test('@story:S2.1 a shield through swidge returns its id and transactions', async () => {
    const alice = await world.actor('alice')

    await alice.mint(TOKENS.usdt, 10n * ONE)

    const result = await alice.swidge.swidge({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, fromTokenAmount: 6n * ONE })

    expect(result).toMatchObject({ id: `31337:shield:${result.hash}`, fromTokenAmount: 6n * ONE, toTokenAmount: 6n * ONE, toTokenAmountMin: 6n * ONE })
    expect(result.hash).toMatch(HASH)
    expect(result.transactions).toEqual([
      { hash: expect.stringMatching(HASH), chain: 31337, type: 'approval' },
      { hash: result.hash, chain: 31337, type: 'source' }
    ])
    expect(result.fees[0].amount).toBeGreaterThan(0n)
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(4n * ONE)
    await expect(alice.account.getConfidentialBalance(TOKENS.cusdt, { autoGrant: true })).resolves.toBe(6n * ONE)
  })

  test('@story:S2.2 an unshield through swidge returns source and destination transactions', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, 4n * ONE)

    const result = await alice.swidge.swidge({ fromToken: TOKENS.cusdt, toToken: TOKENS.usdt, fromTokenAmount: 3n * ONE })

    expect(result).toMatchObject({ id: `31337:unshield:${result.hash}`, fromTokenAmount: 3n * ONE, toTokenAmount: 3n * ONE })
    expect(result.transactions).toEqual([
      { hash: result.hash, chain: 31337, type: 'source' },
      { hash: expect.stringMatching(HASH), chain: 31337, type: 'destination' }
    ])
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(3n * ONE)
    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).resolves.toBe(ONE)
  })

  test('@story:S2.3 the WDK swap interface shields', async () => {
    const alice = await world.actor('alice')

    await alice.mint(TOKENS.erc1363, 2n * ONE)

    const result = await alice.swidge.swap({ tokenIn: TOKENS.erc1363, tokenOut: TOKENS.cerc1363, tokenInAmount: 2n * ONE })

    expect(result).toMatchObject({ hash: expect.stringMatching(/^31337:shield:0x[0-9a-f]{64}$/), tokenInAmount: 2n * ONE, tokenOutAmount: 2n * ONE })
    await expect(alice.account.getConfidentialBalance(TOKENS.cerc1363, { autoGrant: true })).resolves.toBe(2n * ONE)
  })

  test('@story:S2.4 a protocol without a signing account refuses to execute', async () => {
    const protocol = new ZamaShieldProtocol(undefined, world.zamaConfig())

    await expect(protocol.swidge({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, fromTokenAmount: ONE })).rejects.toBeInstanceOf(AccountRequiredError)

    await protocol.dispose()
  })

  test('@story:S2.5 a network fee cap without a native token price is refused', async () => {
    const alice = await world.actor('alice')

    await alice.mint(TOKENS.usdt, ONE)

    await expect(alice.swidge.swidge({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, fromTokenAmount: ONE }, { maxNetworkFeeBps: 100 })).rejects.toBeInstanceOf(FeePriceRequiredError)
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(ONE)
  })

  test('@story:S2.6 a network fee above the cap is refused, and a per-call cap overrides it', async () => {
    const zama = world.zamaConfig()
    const alice = await world.actor('alice', { zama, protocol: { ...zama, nativeTokenPrice: NATIVE_TOKEN_PRICE, maxNetworkFeeBps: 1, maxProtocolFeeBps: 0 } })

    await alice.mint(TOKENS.usdt, 1_000n * ONE)

    await expect(alice.swidge.swidge({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, fromTokenAmount: ONE })).rejects.toBeInstanceOf(MaximumFeeExceededError)
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(1_000n * ONE)

    await expect(alice.swidge.swidge({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, fromTokenAmount: 1_000n * ONE }, { maxNetworkFeeBps: 10_000 })).resolves.toMatchObject({ toTokenAmount: 1_000n * ONE })
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(0n)
  })

  test('@story:S2.8 an unshield through swidge that fails before the unwrap throws and moves nothing', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, ONE)

    const error = await alice.swidge.swidge({ fromToken: TOKENS.cusdt, toToken: TOKENS.usdt, fromTokenAmount: 2n * ONE }).catch(e => e)

    expect(error).toBeInstanceOf(ZamaWdkError)
    expect(error.isUserActionable).toBe(true)
    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).resolves.toBe(ONE)
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(0n)
  })

  test('@story:S2.7 at rate 10^12 the executed shield reports what left the wallet', async () => {
    const alice = await world.actor('alice')

    await alice.mint(TOKENS.dai, 2n * ONE_DAI)

    const result = await alice.swidge.swidge({ fromToken: TOKENS.dai, toToken: TOKENS.cdai, fromTokenAmount: ONE_DAI + 5n })
    const spent = 2n * ONE_DAI - await alice.balanceOf(TOKENS.dai)

    expect(result.fromTokenAmount).toBe(spent)
    await expect(alice.account.getConfidentialBalance(TOKENS.cdai, { autoGrant: true })).resolves.toBe(result.toTokenAmount)
  })
})
