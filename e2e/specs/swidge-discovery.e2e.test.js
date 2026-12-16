import { describe, expect, test } from '@jest/globals'

import { ONE, TOKENS, useWorld } from '../support/world.js'

const world = useWorld()

const token = (address, symbol, decimals) => ({ token: address, chain: 31337, address, symbol, decimals })

describe('discovering routes and managing the protocol', () => {
  test('@story:S4.1 the supported chain is the configured one', async () => {
    const alice = await world.actor('alice')

    await expect(alice.swidge.getSupportedChains()).resolves.toEqual([{ id: 31337, name: 'Chain 31337', type: 'evm', nativeToken: 'ETH' }])
  })

  test('@story:S4.2 supported tokens list both sides of each pair and filter by route and chain', async () => {
    const alice = await world.actor('alice')
    const tokens = options => alice.swidge.getSupportedTokens(options)

    await expect(tokens()).resolves.toEqual([
      token(TOKENS.usdt, 'USDT', 6),
      token(TOKENS.cusdt, 'cUSDT', 6),
      // No metadata configured for this pair: read from the chain.
      token(TOKENS.erc1363, 'TK1363', 6),
      token(TOKENS.cerc1363, 'cTK1363', 6),
      // Decimals configured, symbols read from the chain.
      token(TOKENS.dai, 'DAI', 18),
      token(TOKENS.cdai, 'cDAI', 6)
    ])
    await expect(tokens({ fromToken: TOKENS.usdt })).resolves.toEqual([token(TOKENS.cusdt, 'cUSDT', 6)])
    await expect(tokens({ fromToken: TOKENS.cerc1363.toLowerCase() })).resolves.toEqual([token(TOKENS.erc1363, 'TK1363', 6)])
    await expect(tokens({ fromToken: '0x' + '12'.repeat(20) })).resolves.toEqual([])
    await expect(tokens({ fromChain: 1 })).resolves.toEqual([])
    await expect(tokens({ toChain: 1 })).resolves.toEqual([])
    await expect(tokens({ fromChain: 31337, toChain: '31337' })).resolves.toHaveLength(6)
  })

  test('@story:S5.1 disposing the protocol leaves the account usable and the protocol rebuilds', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, 2n * ONE)

    const protocol = alice.swidge

    await protocol.quoteSwidge({ fromToken: TOKENS.cusdt, toToken: TOKENS.usdt, fromTokenAmount: ONE })
    await protocol.dispose()

    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).resolves.toBe(2n * ONE)
    await expect(protocol.swidge({ fromToken: TOKENS.cusdt, toToken: TOKENS.usdt, fromTokenAmount: ONE })).resolves.toMatchObject({ toTokenAmount: ONE })
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(ONE)
  })
})
