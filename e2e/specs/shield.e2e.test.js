import { describe, expect, test } from '@jest/globals'
import { MaximumFeeExceededError, ValueError, ZamaWdkError } from '@zama-fhe/wdk-wallet-evm-zama'

import { ONE, TOKENS, useWorld } from '../support/world.js'

const world = useWorld()

describe('shielding', () => {
  test('@story:W2.1 a plain ERC-20 shields through approve then wrap', async () => {
    const alice = await world.actor('alice')

    await alice.mint(TOKENS.usdt, 10n * ONE)

    const result = await alice.account.shield({ token: TOKENS.cusdt, amount: 4n * ONE })

    expect(result).toEqual({ hash: expect.stringMatching(/^0x[0-9a-f]{64}$/), approvalHash: expect.stringMatching(/^0x[0-9a-f]{64}$/), fee: expect.any(BigInt) })
    expect(result.fee).toBeGreaterThan(0n)
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(6n * ONE)
    await expect(alice.account.getConfidentialBalance(TOKENS.cusdt, { autoGrant: true })).resolves.toBe(4n * ONE)
  })

  test('@story:W2.2 an ERC-1363 token shields in one transaction', async () => {
    const alice = await world.actor('alice')

    await alice.mint(TOKENS.erc1363, 5n * ONE)

    const result = await alice.account.shield({ token: TOKENS.cerc1363, amount: 2n * ONE })

    expect(result).not.toHaveProperty('approvalHash')
    expect(result.fee).toBeGreaterThan(0n)
    await expect(alice.balanceOf(TOKENS.erc1363)).resolves.toBe(3n * ONE)
    await expect(alice.account.getConfidentialBalance(TOKENS.cerc1363, { autoGrant: true })).resolves.toBe(2n * ONE)
  })

  test('@story:W2.3 shielding more than the balance fails without moving funds or leaking the amount', async () => {
    const alice = await world.actor('alice')

    await alice.mint(TOKENS.usdt, 1_234_567n)

    const error = await alice.account.shield({ token: TOKENS.cusdt, amount: 9_876_543n }).catch(e => e)

    expect(error).toBeInstanceOf(ZamaWdkError)
    expect(error.isUserActionable).toBe(true)
    expect(error.message).not.toMatch(/1234567|9876543|1\.234567|9\.876543/)
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(1_234_567n)
  })

  test('@story:W2.4 a non-positive or non-integer amount is refused', async () => {
    const alice = await world.actor('alice')

    for (const amount of [0n, -1n, 'ten', 1.5]) {
      await expect(alice.account.shield({ token: TOKENS.cusdt, amount })).rejects.toBeInstanceOf(ValueError)
    }
  })

  test('@story:W2.5 the WDK fee cap reaches the caller unchanged', async () => {
    const operator = await world.operator()
    const carol = await world.actor('carol', { transactionMaxFee: 1n })

    await operator.mint(TOKENS.usdt, ONE, { to: carol.address })

    await expect(carol.account.shield({ token: TOKENS.cusdt, amount: ONE })).rejects.toBeInstanceOf(MaximumFeeExceededError)
    await expect(carol.balanceOf(TOKENS.usdt)).resolves.toBe(ONE)
  })
})
