import { describe, expect, test } from '@jest/globals'
import { ValueError, ZamaWdkError } from '@zama-fhe/wdk-wallet-evm-zama'

import { ONE, TOKENS, useWorld } from '../support/world.js'

const world = useWorld()

describe('confidential transfers', () => {
  test('@story:W3.1 the amount moves from the sender to the recipient', async () => {
    const alice = await world.actor('alice')
    const bob = await world.actor('bob')

    await alice.holdConfidential(TOKENS.cusdt, 5n * ONE)

    const result = await alice.account.confidentialTransfer({ token: TOKENS.cusdt, recipient: bob.address, amount: 2n * ONE })

    expect(result).toEqual({ hash: expect.stringMatching(/^0x[0-9a-f]{64}$/), fee: expect.any(BigInt) })
    expect(result.fee).toBeGreaterThan(0n)
    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).resolves.toBe(3n * ONE)
    await expect(bob.account.getConfidentialBalance(TOKENS.cusdt, { autoGrant: true })).resolves.toBe(2n * ONE)
  })

  test('@story:W3.2 transferring more than the balance fails and sends nothing', async () => {
    const alice = await world.actor('alice')
    const bob = await world.actor('bob')

    await alice.holdConfidential(TOKENS.cusdt, ONE)

    const error = await alice.account.confidentialTransfer({ token: TOKENS.cusdt, recipient: bob.address, amount: 2n * ONE }).catch(e => e)

    expect(error).toBeInstanceOf(ZamaWdkError)
    expect(error.isUserActionable).toBe(true)
    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).resolves.toBe(ONE)
    await expect(bob.account.getConfidentialBalance(TOKENS.cusdt, { autoGrant: true })).resolves.toBe(0n)
  })

  test('@story:W3.3 an invalid recipient or amount is refused', async () => {
    const alice = await world.actor('alice')
    const bob = await world.actor('bob')

    await expect(alice.account.confidentialTransfer({ token: TOKENS.cusdt, recipient: 'bob', amount: ONE })).rejects.toBeInstanceOf(ValueError)
    await expect(alice.account.confidentialTransfer({ token: TOKENS.cusdt, recipient: bob.address, amount: 0n })).rejects.toBeInstanceOf(ValueError)
    await expect(alice.account.confidentialTransfer({ token: 'cusdt', recipient: bob.address, amount: ONE })).rejects.toBeInstanceOf(ValueError)
  })

  test('@story:W3.4 the quote charges the configured gas estimate at the max fee per gas', async () => {
    // No new blocks, so the fee rate stays the same while we read it.
    await world.pauseMining()

    const alice = await world.actor('alice', { zama: world.zamaConfig({ gasEstimates: { confidentialTransfer: 123_456n } }) })
    const { maxFeePerGas } = await world.provider.getFeeData()

    await expect(alice.account.quoteConfidentialTransfer({ token: TOKENS.cusdt, recipient: alice.address, amount: ONE })).resolves.toEqual({ fee: 123_456n * maxFeePerGas })
  })

  test('@story:W3.5 a sender on the denylist cannot transfer', async () => {
    const operator = await world.operator()
    const alice = await world.actor('alice')
    const bob = await world.actor('bob')

    await alice.holdConfidential(TOKENS.cusdt, 2n * ONE)
    await operator.blockUser(TOKENS.cusdt, alice.address)

    const error = await alice.account.confidentialTransfer({ token: TOKENS.cusdt, recipient: bob.address, amount: ONE }).catch(e => e)

    expect(error).toBeInstanceOf(ZamaWdkError)
    expect(error.isUserActionable).toBe(false)
    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).resolves.toBe(2n * ONE)
  })
})
