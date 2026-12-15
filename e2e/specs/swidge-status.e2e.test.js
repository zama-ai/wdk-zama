import { describe, expect, test } from '@jest/globals'
import ZamaShieldProtocol, { AccountRequiredError, NoSuchElementError, ValueError } from '@zama-fhe/wdk-protocol-swidge-zama'
import { Interface } from 'ethers'

import { ONE, TOKENS, useWorld } from '../support/world.js'

const world = useWorld()

const UNKNOWN_HASH = '0x' + 'ab'.repeat(32)

describe('tracking and recovering a shield or unshield', () => {
  test('@story:S3.1 a shield is pending in the mempool, then completed', async () => {
    const alice = await world.actor('alice')

    await alice.mint(TOKENS.erc1363, ONE)
    await world.pauseMining()

    const swidge = alice.swidge.swidge({ fromToken: TOKENS.erc1363, toToken: TOKENS.cerc1363, fromTokenAmount: ONE })
    const [hash] = await world.pendingTransactions()

    await expect(alice.swidge.getSwidgeStatus(`31337:shield:${hash}`)).resolves.toEqual({ status: 'pending', transactions: [{ hash, chain: 31337, type: 'source' }] })

    await world.resumeMining()

    const { id } = await swidge

    expect(id).toBe(`31337:shield:${hash}`)
    await expect(alice.swidge.getSwidgeStatus(id)).resolves.toEqual({ status: 'completed', transactions: [{ hash, chain: 31337, type: 'source' }] })
  })

  test('@story:S3.2 a completed unshield reports both transactions', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, ONE)

    const result = await alice.swidge.swidge({ fromToken: TOKENS.cusdt, toToken: TOKENS.usdt, fromTokenAmount: ONE })

    // Checked later, after other activity on the chain.
    await alice.mint(TOKENS.erc1363, ONE)

    await expect(alice.swidge.getSwidgeStatus(result.id)).resolves.toEqual({ status: 'completed', transactions: result.transactions })
  })

  test('@story:S3.3 an interrupted unshield needs action, and a new protocol instance resumes it', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, 3n * ONE)
    world.dropTransactionsAfter(1)

    const interrupted = await alice.swidge.swidge({ fromToken: TOKENS.cusdt, toToken: TOKENS.usdt, fromTokenAmount: 2n * ONE })

    world.rpc.heal()

    expect(interrupted.transactions).toEqual([{ hash: interrupted.hash, chain: 31337, type: 'source' }])
    expect(interrupted.fees[0].amount).toBeGreaterThan(0n)
    await expect(alice.swidge.getSwidgeStatus(interrupted.id)).resolves.toMatchObject({ status: 'action-required' })

    // WDK builds a new protocol instance on every getSwidgeProtocol call: the id alone is enough.
    const resumed = await alice.account.getSwidgeProtocol('zama').resumeSwidge(interrupted.id)

    expect(resumed).toMatchObject({ id: interrupted.id, hash: interrupted.hash, fromTokenAmount: 2n * ONE, toTokenAmount: 2n * ONE, toTokenAmountMin: 2n * ONE })
    expect(resumed.transactions.map(tx => tx.type)).toEqual(['source', 'destination'])
    expect(resumed.fees[0].amount).toBeGreaterThan(0n)
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(2n * ONE)
    await expect(alice.swidge.getSwidgeStatus(interrupted.id)).resolves.toEqual({ status: 'completed', transactions: resumed.transactions })
  })

  test('@story:S3.4 resuming a finalized unshield returns its destination at no cost', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, ONE)

    const done = await alice.swidge.swidge({ fromToken: TOKENS.cusdt, toToken: TOKENS.usdt, fromTokenAmount: ONE })
    const resumed = await alice.swidge.resumeSwidge(done.id)

    expect(resumed.transactions).toEqual(done.transactions)
    expect(resumed.fees[0].amount).toBe(0n)
    expect(resumed).toMatchObject({ fromTokenAmount: ONE, toTokenAmount: ONE })
    await expect(alice.balanceOf(TOKENS.usdt)).resolves.toBe(ONE)
  })

  test('@story:S3.5 a reverted transaction, or one that requested no unwrap, has failed', async () => {
    const alice = await world.actor('alice')

    // A finalize for an unwrap request that does not exist: mined, and reverted.
    const wrapper = new Interface(['function finalizeUnwrap(bytes32 unwrapRequestId, bytes32[] handles, bytes cleartexts, bytes decryptionProof)'])
    const reverted = await world.sendUnchecked({ from: alice.address, to: TOKENS.cusdt, gas: 500_000n, data: wrapper.encodeFunctionData('finalizeUnwrap', ['0x' + '00'.repeat(32), [], '0x', '0x']) })

    await expect(alice.swidge.getSwidgeStatus(`31337:unshield:${reverted}`)).resolves.toEqual({ status: 'failed', transactions: [{ hash: reverted, chain: 31337, type: 'source' }] })

    const { hash: mint } = await alice.account.sendTransaction({ to: alice.address, value: 1n })

    await alice.account.waitForTransaction(mint)
    await expect(alice.swidge.getSwidgeStatus(`31337:unshield:${mint}`)).resolves.toMatchObject({ status: 'failed' })
  })

  test('@story:S3.6 unknown, malformed and foreign ids are refused', async () => {
    const alice = await world.actor('alice')

    await expect(alice.swidge.getSwidgeStatus(`31337:shield:${UNKNOWN_HASH}`)).rejects.toBeInstanceOf(NoSuchElementError)
    await expect(alice.swidge.getSwidgeStatus('31337:swap:0x1234')).rejects.toBeInstanceOf(ValueError)
    await expect(alice.swidge.getSwidgeStatus(`1:shield:${UNKNOWN_HASH}`)).rejects.toBeInstanceOf(ValueError)
  })

  test('@story:S3.7 without logs a finalized unshield is still completed', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, ONE)

    const done = await alice.swidge.swidge({ fromToken: TOKENS.cusdt, toToken: TOKENS.usdt, fromTokenAmount: ONE })

    world.rpc.refuse('eth_getLogs')

    await expect(alice.swidge.getSwidgeStatus(done.id)).resolves.toEqual({ status: 'completed', transactions: [{ hash: done.hash, chain: 31337, type: 'source' }] })
  })

  test('@story:S3.8 resuming refuses shields, foreign ids, unmined or failed transactions and read-only protocols', async () => {
    const alice = await world.actor('alice')

    await alice.holdConfidential(TOKENS.cusdt, ONE)

    const shield = await alice.swidge.swidge({ fromToken: TOKENS.usdt, toToken: TOKENS.cusdt, fromTokenAmount: ONE }).catch(e => e)
    const unshieldId = `31337:unshield:${UNKNOWN_HASH}`

    await expect(alice.swidge.resumeSwidge(`31337:shield:${shield.hash ?? UNKNOWN_HASH}`)).rejects.toBeInstanceOf(ValueError)
    await expect(alice.swidge.resumeSwidge(`1:unshield:${UNKNOWN_HASH}`)).rejects.toBeInstanceOf(ValueError)
    await expect(alice.swidge.resumeSwidge(unshieldId)).rejects.toBeInstanceOf(NoSuchElementError)

    // Mined, but nothing to resume: a reverted transaction, and one that requested no unwrap.
    const wrapper = new Interface(['function finalizeUnwrap(bytes32 unwrapRequestId, bytes32[] handles, bytes cleartexts, bytes decryptionProof)'])
    const reverted = await world.sendUnchecked({ from: alice.address, to: TOKENS.cusdt, gas: 500_000n, data: wrapper.encodeFunctionData('finalizeUnwrap', ['0x' + '00'.repeat(32), [], '0x', '0x']) })
    const { hash: plain } = await alice.account.sendTransaction({ to: alice.address, value: 1n })

    await alice.account.waitForTransaction(plain)

    for (const hash of [reverted, plain]) {
      const error = await alice.swidge.resumeSwidge(`31337:unshield:${hash}`).catch(e => e)

      expect(error).toBeInstanceOf(ValueError)
      expect(error.message).toBe('The unwrap transaction failed; there is nothing to resume.')
    }

    const readOnly = new ZamaShieldProtocol(undefined, world.zamaConfig())

    await expect(readOnly.resumeSwidge(unshieldId)).rejects.toBeInstanceOf(AccountRequiredError)

    await readOnly.dispose()
  })
})
