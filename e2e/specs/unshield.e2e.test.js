import { describe, expect, test } from '@jest/globals'
import { UnshieldPendingError, ValueError, ZamaWdkError } from '@zama-fhe/wdk-wallet-evm-zama'

import { ONE, TOKENS, useWorld } from '../support/world.js'

const world = useWorld()

describe('unshielding', () => {
  test('@story:W4.1 unshield runs both phases in order and returns the ERC-20', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, 5n * ONE)

    const events = []
    const result = await alice.account.unshield({ token: TOKENS.cusdt, amount: 2n * ONE }, {
      onUnwrapSubmitted: hash => events.push(['unwrap', hash]),
      onFinalizing: () => events.push(['finalizing']),
      onFinalizeSubmitted: hash => events.push(['finalize', hash])
    })

    expect(events).toEqual([['unwrap', result.unwrapHash], ['finalizing'], ['finalize', result.finalizeHash]])
    expect(result.fee).toBeGreaterThan(0n)
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(2n * ONE)
    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).resolves.toBe(3n * ONE)
  })

  test('@story:W4.2 an unshield interrupted after the unwrap can be resumed', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, 3n * ONE)
    world.dropTransactionsAfter(1)

    const error = await alice.account.unshield({ token: TOKENS.cusdt, amount: ONE }).catch(e => e)

    expect(error).toBeInstanceOf(UnshieldPendingError)
    expect(error.isUserActionable).toBe(true)
    // The cause says why the finalize did not happen.
    expect(error.cause).toBeInstanceOf(Error)
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(0n)

    world.rpc.heal()

    await expect(alice.account.getPendingUnshield(TOKENS.cusdt)).resolves.toBe(error.unwrapHash)

    const resumed = await alice.account.resumeUnshield({ token: TOKENS.cusdt, unwrapHash: error.unwrapHash })

    expect(resumed.finalizeHash).toMatch(/^0x[0-9a-f]{64}$/)
    expect(resumed.fee).toBeGreaterThan(0n)
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(ONE)
    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).resolves.toBe(2n * ONE)
    await expect(alice.account.getPendingUnshield(TOKENS.cusdt)).resolves.toBeNull()
  })

  test('@story:W4.3 resuming a finalized unshield reports that nothing was left to do', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, ONE)

    const { unwrapHash } = await alice.account.unshield({ token: TOKENS.cusdt, amount: ONE })

    await expect(alice.account.resumeUnshield({ token: TOKENS.cusdt, unwrapHash })).resolves.toEqual({ finalizeHash: null, fee: 0n })
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(ONE)
  })

  test('@story:W4.4 unshielding more than the balance fails before any unwrap', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, ONE)

    const error = await alice.account.unshield({ token: TOKENS.cusdt, amount: 2n * ONE }).catch(e => e)

    expect(error).toBeInstanceOf(ZamaWdkError)
    expect(error).not.toBeInstanceOf(UnshieldPendingError)
    expect(error.isUserActionable).toBe(true)
    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).resolves.toBe(ONE)
  })

  test('@story:W4.5 resuming with a malformed hash is refused', async () => {
    const alice = await world.actor('alice')

    const hash = '0x' + 'ab'.repeat(32)

    for (const unwrapHash of ['0x123', hash + '00', 'ff' + hash]) {
      const error = await alice.account.resumeUnshield({ token: TOKENS.cusdt, unwrapHash }).catch(e => e)

      expect(error).toBeInstanceOf(ValueError)
      expect(error.message).toBe('Invalid unwrapHash: expected a transaction hash.')
    }
  })
})
