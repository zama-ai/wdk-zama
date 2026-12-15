import { describe, expect, test } from '@jest/globals'
import { PermitRequiredError, UnsupportedTokenError, ValueError, ZamaWdkError } from '@zama-fhe/wdk-wallet-evm-zama'

import { ONE, TOKENS, useWorld } from '../support/world.js'

const world = useWorld()

describe('reading a confidential balance', () => {
  test('@story:W1.1 without a permit the read asks for one and signs nothing', async () => {
    const alice = await world.actor('alice')

    const error = await alice.confidentialBalanceOf(TOKENS.cusdt).catch(e => e)

    expect(error).toBeInstanceOf(PermitRequiredError)
    expect(error.isUserActionable).toBe(true)
    expect(error.tokens).toEqual([TOKENS.cusdt])
    await expect(alice.account.hasDecryptPermit([TOKENS.cusdt])).resolves.toBe(false)
  })

  test('@story:W1.2 with a permit the decrypted balance is the shielded amount', async () => {
    const alice = await world.actor('alice')

    await alice.mint(TOKENS.usdt, 10n * ONE)
    await alice.account.shield({ token: TOKENS.cusdt, amount: 7n * ONE })
    await alice.account.grantDecryptPermit([TOKENS.cusdt])

    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).resolves.toBe(7n * ONE)
  })

  test('@story:W1.3 autoGrant signs a permit on the fly', async () => {
    const alice = await world.actor('alice')

    await alice.mint(TOKENS.usdt, 5n * ONE)
    await alice.account.shield({ token: TOKENS.cusdt, amount: 5n * ONE })

    await expect(alice.account.getConfidentialBalance(TOKENS.cusdt, { autoGrant: true })).resolves.toBe(5n * ONE)
    await expect(alice.account.hasDecryptPermit([TOKENS.cusdt])).resolves.toBe(true)
  })

  test('@story:W1.4 granting and revoking permits switches reads on and off', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, ONE)

    await expect(alice.account.hasDecryptPermit([TOKENS.cusdt])).resolves.toBe(true)

    await alice.account.revokeDecryptPermits([TOKENS.cusdt])

    await expect(alice.account.hasDecryptPermit([TOKENS.cusdt])).resolves.toBe(false)
    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).rejects.toBeInstanceOf(PermitRequiredError)

    await alice.account.grantDecryptPermit([TOKENS.cusdt, TOKENS.cerc1363])
    await alice.account.revokeDecryptPermits()

    await expect(alice.account.hasDecryptPermit([TOKENS.cerc1363])).resolves.toBe(false)
    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).rejects.toBeInstanceOf(PermitRequiredError)
  })

  test('@story:W1.5 plaintext balance reads refuse confidential tokens and still read ERC-20s', async () => {
    const alice = await world.actor('alice')

    await alice.mint(TOKENS.usdt, 3n * ONE)

    await expect(alice.account.getTokenBalance(TOKENS.cusdt)).rejects.toBeInstanceOf(UnsupportedTokenError)
    await expect(alice.account.getTokenBalances([TOKENS.usdt, TOKENS.cdai.toLowerCase()])).rejects.toBeInstanceOf(UnsupportedTokenError)
    await expect(alice.account.getTokenBalance(TOKENS.usdt)).resolves.toBe(3n * ONE)
    await expect(alice.account.getTokenBalances([TOKENS.usdt, TOKENS.dai])).resolves.toEqual({ [TOKENS.usdt]: 3n * ONE, [TOKENS.dai]: 0n })
  })

  test('@story:W1.6 a disposed account can no longer read', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, ONE)

    alice.account.dispose()

    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).rejects.toBeInstanceOf(ZamaWdkError)
  })

  test('@story:W1.7 an invalid token address is refused', async () => {
    const alice = await world.actor('alice')

    await expect(alice.confidentialBalanceOf('cusdt')).rejects.toBeInstanceOf(ValueError)
    await expect(alice.account.grantDecryptPermit(['0x1234'])).rejects.toBeInstanceOf(ValueError)
  })
})
