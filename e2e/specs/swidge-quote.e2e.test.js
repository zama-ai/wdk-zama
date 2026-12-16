import { describe, expect, test } from '@jest/globals'
import { SwapError } from '@tetherto/wdk-wallet/protocols'
import ZamaShieldProtocol, { UnsupportedRouteError, ValueError } from '@zama-fhe/wdk-protocol-swidge-zama'
import { zeroAddress } from 'viem'

import { ONE, ONE_DAI, TOKENS, useWorld } from '../support/world.js'

const world = useWorld()

const OTHER = '0x' + '12'.repeat(20)

describe('quoting a shield or unshield', () => {
  test('@story:S1.1 a shield quote at rate 1 is one to one with a native network fee', async () => {
    const alice = await world.actor('alice')

    const quote = await alice.swidge.quoteSwidge({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, fromTokenAmount: 25n * ONE })

    expect(quote).toEqual({
      fromTokenAmount: 25n * ONE,
      toTokenAmount: 25n * ONE,
      toTokenAmountMin: 25n * ONE,
      fees: [{ type: 'network', amount: expect.any(BigInt), token: zeroAddress, chain: 31337, included: false, description: expect.any(String) }],
      estimatedDuration: 30,
      priceImpact: 0
    })
    expect(quote.fees[0].amount).toBeGreaterThan(0n)

    const swapQuote = await alice.swidge.quoteSwap({ tokenIn: TOKENS.usdt, tokenOut: TOKENS.cusdt, tokenInAmount: 25n * ONE })

    expect(swapQuote).toEqual({ fee: expect.any(BigInt), tokenInAmount: 25n * ONE, tokenOutAmount: 25n * ONE })
    expect(swapQuote.fee).toBeGreaterThan(0n)
  })

  test('@story:S1.2 quotes charge the gas of each phase at the max fee per gas, and an unshield takes longer', async () => {
    // No new blocks, so the fee rate stays the same while we read it.
    await world.pauseMining()

    const gasEstimates = { approve: 1_000n, wrap: 20_000n, unwrap: 300_000n, finalizeUnwrap: 4_000_000n }
    const alice = await world.actor('alice', { zama: world.zamaConfig({ gasEstimates }) })
    const { maxFeePerGas } = await world.provider.getFeeData()

    const shield = await alice.swidge.quoteSwidge({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, fromTokenAmount: ONE })
    const unshield = await alice.swidge.quoteSwidge({ fromToken: TOKENS.cusdt, toToken: TOKENS.usdt, fromTokenAmount: ONE })

    expect(shield).toMatchObject({ estimatedDuration: 30, fees: [{ amount: 21_000n * maxFeePerGas }] })
    expect(unshield).toMatchObject({ fromTokenAmount: ONE, toTokenAmount: ONE, estimatedDuration: 90, fees: [{ amount: 4_300_000n * maxFeePerGas }] })
  })

  test('@story:S1.3 at rate 10^12 quotes report what the wrapper moves', async () => {
    const alice = await world.actor('alice')
    const quote = options => alice.swidge.quoteSwidge(options)

    // Shield exact-in: the wrapper takes whole confidential units only; the remainder stays.
    await expect(quote({ fromToken: TOKENS.dai, toToken: TOKENS.cdai, fromTokenAmount: ONE_DAI + 5n })).resolves.toMatchObject({ fromTokenAmount: ONE_DAI, toTokenAmount: ONE })
    // Less than one confidential unit cannot be shielded.
    await expect(quote({ fromToken: TOKENS.dai, toToken: TOKENS.cdai, fromTokenAmount: 10n ** 12n - 1n })).rejects.toBeInstanceOf(ValueError)
    // Shield exact-out: the input is exactly the output times the rate.
    await expect(quote({ fromToken: TOKENS.dai, toToken: TOKENS.cdai, toTokenAmount: 3n })).resolves.toMatchObject({ fromTokenAmount: 3n * 10n ** 12n, toTokenAmount: 3n })
    // Unshield exact-in: every confidential unit becomes rate ERC-20 units.
    await expect(quote({ fromToken: TOKENS.cdai, toToken: TOKENS.dai, fromTokenAmount: 3n })).resolves.toMatchObject({ fromTokenAmount: 3n, toTokenAmount: 3n * 10n ** 12n })
    // Unshield exact-out: the input rounds up, so the output covers the request.
    await expect(quote({ fromToken: TOKENS.cdai, toToken: TOKENS.dai, toTokenAmount: ONE_DAI + 5n })).resolves.toMatchObject({ fromTokenAmount: ONE + 1n, toTokenAmount: (ONE + 1n) * 10n ** 12n })
  })

  test('@story:S1.4 routes other than shield and unshield of a configured pair are refused', async () => {
    const alice = await world.actor('alice')
    const quote = options => alice.swidge.quoteSwidge({ fromTokenAmount: ONE, ...options })

    await expect(quote({ fromToken: TOKENS.usdt, toToken: TOKENS.usdt })).rejects.toBeInstanceOf(UnsupportedRouteError)
    await expect(quote({ fromToken: TOKENS.usdt, toToken: TOKENS.cdai })).rejects.toBeInstanceOf(UnsupportedRouteError)
    await expect(quote({ fromToken: OTHER, toToken: TOKENS.usdt })).rejects.toBeInstanceOf(UnsupportedRouteError)
    await expect(quote({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, toChain: 1 })).rejects.toBeInstanceOf(UnsupportedRouteError)
    await expect(quote({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, toChain: '31337' })).resolves.toMatchObject({ toTokenAmount: ONE })
    await expect(alice.swidge.quoteSwap({ tokenIn: TOKENS.usdt, tokenOut: OTHER, tokenInAmount: ONE })).rejects.toBeInstanceOf(SwapError)
  })

  test('@story:S1.5 invalid quote requests are refused', async () => {
    const alice = await world.actor('alice')
    const bob = await world.actor('bob')
    const quote = options => alice.swidge.quoteSwidge({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, ...options })

    await expect(quote({ fromToken: 'usdt', fromTokenAmount: ONE })).rejects.toBeInstanceOf(ValueError)
    await expect(quote({ toToken: undefined, fromTokenAmount: ONE })).rejects.toBeInstanceOf(ValueError)
    await expect(quote({})).rejects.toBeInstanceOf(ValueError)
    await expect(quote({ fromTokenAmount: ONE, toTokenAmount: ONE })).rejects.toBeInstanceOf(ValueError)
    await expect(quote({ fromTokenAmount: 0n })).rejects.toBeInstanceOf(ValueError)
    await expect(quote({ toTokenAmount: -1n })).rejects.toBeInstanceOf(ValueError)
    await expect(quote({ fromTokenAmount: 'lots' })).rejects.toBeInstanceOf(ValueError)
    await expect(quote({ fromTokenAmount: ONE, minAmountOut: ONE + 1n })).rejects.toBeInstanceOf(ValueError)
    await expect(quote({ fromTokenAmount: ONE, minAmountOut: ONE })).resolves.toMatchObject({ toTokenAmount: ONE })
    await expect(quote({ fromTokenAmount: ONE, recipient: bob.address })).rejects.toBeInstanceOf(ValueError)
    await expect(quote({ fromTokenAmount: ONE, recipient: alice.address.toLowerCase() })).resolves.toMatchObject({ toTokenAmount: ONE })
  })

  test('@story:S1.6 a protocol without an account quotes', async () => {
    const protocol = new ZamaShieldProtocol(undefined, world.zamaConfig())

    await expect(protocol.quoteSwidge({ fromToken: TOKENS.cusdt, toToken: TOKENS.usdt, fromTokenAmount: ONE, recipient: OTHER })).resolves.toMatchObject({ toTokenAmount: ONE })

    await protocol.dispose()
  })

  test('@story:S1.7 token addresses match in any letter case', async () => {
    const alice = await world.actor('alice')

    await expect(alice.swidge.quoteSwidge({ fromToken: TOKENS.usdt.toLowerCase(), toToken: TOKENS.cusdt.toUpperCase().replace('0X', '0x'), fromTokenAmount: ONE })).resolves.toMatchObject({ toTokenAmount: ONE })
  })
})
