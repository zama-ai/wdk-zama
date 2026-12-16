import { describe, expect, jest, test } from '@jest/globals'
import { cleartext } from '@zama-fhe/sdk'
import { sepolia } from '@zama-fhe/sdk/chains'
import { JsonRpcProvider } from 'ethers'

import { resolveChain, toRelayerNetwork, pickRpc, buildEthersProvider } from '../../src/adapter/chain.js'
import { createZamaSdk, getSharedZamaSdk, disposeSharedZamaSdk, resolveRelayer, isWritableAccount } from '../../src/adapter/create-zama-sdk.js'
import { ZamaWdkError } from '../../src/errors.js'

const ADDRESS = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'

/** A minimal EIP-1193 provider that only knows its chain id. */
function fakeEip1193 (chainId) {
  return {
    request: jest.fn(async ({ method }) => {
      if (method === 'eth_chainId') return '0x' + chainId.toString(16)
      if (method === 'eth_accounts') return []
      throw new Error(`unexpected method ${method}`)
    })
  }
}

function fakeAccount (config = {}) {
  return {
    _config: config,
    getAddress: async () => ADDRESS,
    signTypedData: async () => '0x',
    sendTransaction: async () => ({ hash: '0x' + '00'.repeat(32), fee: 0n })
  }
}

describe('resolveChain', () => {
  test('resolves presets by detected chain id when omitted', () => {
    expect(resolveChain(undefined, 11155111)).toBe(sepolia)
    expect(() => resolveChain(undefined, 31337)).toThrow(ZamaWdkError)
  })

  test('accepts a full chain object and rejects unknown names', () => {
    const custom = { ...sepolia, id: 31337 }

    expect(resolveChain(custom)).toBe(custom)
    expect(() => resolveChain('base')).toThrow(ZamaWdkError)
  })
})

describe('toRelayerNetwork', () => {
  test('rejects unsupported values', () => {
    expect(() => toRelayerNetwork({})).toThrow(ZamaWdkError)
    expect(() => toRelayerNetwork(undefined)).toThrow(ZamaWdkError)
  })
})

describe('buildEthersProvider / pickRpc', () => {
  test('builds a JsonRpcProvider from a url and reuses an ethers provider', () => {
    const built = buildEthersProvider('https://rpc.example', 11155111)
    const own = new JsonRpcProvider('https://rpc.example', 11155111, { staticNetwork: true })

    expect(built).toBeInstanceOf(JsonRpcProvider)
    expect(buildEthersProvider(own)).toBe(own)
    expect(pickRpc(['a', 'b'])).toBe('a')
    expect(() => buildEthersProvider(undefined)).toThrow(ZamaWdkError)

    built.destroy()
    own.destroy()
  })
})

describe('resolveRelayer', () => {
  test('accepts relayer objects, factories and the cleartext name', async () => {
    const relayer = cleartext()

    expect(await resolveRelayer(relayer)).toBe(relayer)
    expect(await resolveRelayer(() => relayer)).toBe(relayer)
    expect((await resolveRelayer('cleartext')).type).toBe('cleartext')
    expect((await resolveRelayer('node')).type).toBe('node')
    expect((await resolveRelayer(undefined)).type).toBe('node')
  })
})

describe('isWritableAccount', () => {
  test('requires getAddress, signTypedData and sendTransaction', () => {
    expect(isWritableAccount(fakeAccount())).toBe(true)
    expect(isWritableAccount({ getAddress: async () => ADDRESS })).toBe(false)
    expect(isWritableAccount(undefined)).toBe(false)
  })
})

describe('createZamaSdk', () => {
  test('throws without any rpc', async () => {
    await expect(createZamaSdk(fakeAccount(), { relayer: 'node' })).rejects.toThrow(ZamaWdkError)
  })
})

describe('getSharedZamaSdk', () => {
  test('shares one context per account and config object', async () => {
    const account = fakeAccount({ provider: fakeEip1193(11155111) })
    const config = { chain: 'sepolia', relayer: 'node' }

    const first = await getSharedZamaSdk(account, config)
    const second = await getSharedZamaSdk(account, config)
    const other = await getSharedZamaSdk(account, { ...config })

    expect(second).toBe(first)
    expect(other).not.toBe(first)

    await disposeSharedZamaSdk(account, config)

    const rebuilt = await getSharedZamaSdk(account, config)

    expect(rebuilt).not.toBe(first)

    await disposeSharedZamaSdk(account, config)
    await disposeSharedZamaSdk(account, { ...config })
    other.dispose()
  })
})
