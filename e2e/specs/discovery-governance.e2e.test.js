import { describe, expect, test } from '@jest/globals'
import WdkPolicies, { PolicyViolationError } from '@tetherto/wdk-policies'
import ZamaShieldProtocol from '@zama-fhe/wdk-protocol-swidge-zama'

import { ONE, TOKENS, useWorld } from '../support/world.js'

const world = useWorld()

describe('finding the wrapper of an ERC-20', () => {
  test('@story:W5.1 the registry answers for a registered ERC-20', async () => {
    // No pairs option at all: only the on-chain registry can answer.
    const alice = await world.actor('alice', { zama: world.zamaConfig({ pairs: undefined }) })

    await expect(alice.account.getConfidentialTokenFor(TOKENS.erc1363)).resolves.toBe(TOKENS.cerc1363)
  })

  test('@story:W5.2 an ERC-20 the registry does not know falls back to the configured pairs', async () => {
    const alice = await world.actor('alice')

    await expect(alice.account.getConfidentialTokenFor(TOKENS.dai.toLowerCase())).resolves.toBe(TOKENS.cdai)
  })

  test('@story:W5.3 an ERC-20 nobody knows has no wrapper', async () => {
    const alice = await world.actor('alice')

    await expect(alice.account.getConfidentialTokenFor('0x' + '12'.repeat(20))).resolves.toBeNull()
  })

  test('@story:W5.4 without a registry the configured pairs still answer', async () => {
    const alice = await world.actor('alice', { zama: world.zamaConfig({ chain: { ...world.chain, registryAddress: undefined } }) })

    await expect(alice.account.getConfidentialTokenFor(TOKENS.usdt)).resolves.toBe(TOKENS.cusdt)
  })
})

describe('governance through WDK policies', () => {
  test('@story:W6.1 a policy refuses a confidential transfer above its cap and lets smaller ones through', async () => {
    const policies = new WdkPolicies().register({
      id: 'transfer-cap',
      name: 'Cap confidential transfers at 1 USDT',
      scope: 'project',
      rules: [
        { name: 'allow-everything-else', operation: '*', action: 'ALLOW', conditions: [() => true] },
        { name: 'deny-over-1-usdt', operation: 'confidentialTransfer', action: 'DENY', conditions: [({ args }) => args[0].amount > ONE] }
      ]
    })

    const alice = await world.actor('alice', { policies })
    const bob = await world.actor('bob')

    await alice.holdConfidential(TOKENS.cusdt, 3n * ONE)

    const error = await alice.account.confidentialTransfer({ token: TOKENS.cusdt, recipient: bob.address, amount: 2n * ONE }).catch(e => e)

    expect(error).toBeInstanceOf(PolicyViolationError)
    expect(error).toMatchObject({ policyId: 'transfer-cap', ruleName: 'deny-over-1-usdt' })
    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).resolves.toBe(3n * ONE)

    await alice.account.confidentialTransfer({ token: TOKENS.cusdt, recipient: bob.address, amount: ONE })

    await expect(alice.confidentialBalanceOf(TOKENS.cusdt)).resolves.toBe(2n * ONE)
    policies.dispose()
  })

  test('@story:W6.2 a protocol registered on a governed account quotes, and a policy can refuse its swidge', async () => {
    const policies = new WdkPolicies().register({
      id: 'no-swidge',
      name: 'No shielding through the swap screen',
      scope: 'project',
      rules: [
        { name: 'allow-everything-else', operation: '*', action: 'ALLOW', conditions: [() => true] },
        { name: 'deny-swidge', operation: 'swidge', action: 'DENY', conditions: [() => true] }
      ]
    })

    const alice = await world.actor('alice', { policies })

    await alice.mint(TOKENS.usdt, 2n * ONE)

    // The governed account hides its protected members; the protocol must not need them.
    alice.account.registerProtocol('governed', ZamaShieldProtocol, world.zamaConfig())

    const protocol = alice.account.getSwidgeProtocol('governed')

    await expect(protocol.quoteSwidge({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, fromTokenAmount: ONE })).resolves.toMatchObject({ toTokenAmount: ONE })

    const error = await protocol.swidge({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, fromTokenAmount: ONE }).catch(e => e)

    expect(error).toBeInstanceOf(PolicyViolationError)
    expect(error).toMatchObject({ policyId: 'no-swidge', ruleName: 'deny-swidge' })
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(2n * ONE)
    policies.dispose()
  })
})
