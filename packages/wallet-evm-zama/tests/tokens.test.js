import { describe, expect, test } from '@jest/globals'

import { CUSDT_MAINNET, USDT_MAINNET, normalizePairs } from '../src/tokens.js'

describe('tokens', () => {
  test('normalizes addresses and deduplicates by confidential token, later entries winning', () => {
    const normalized = normalizePairs([
      { erc20: USDT_MAINNET.toLowerCase(), confidential: CUSDT_MAINNET.toLowerCase(), symbol: 'old' },
      { erc20: USDT_MAINNET, confidential: CUSDT_MAINNET, symbol: 'new' }
    ])

    expect(normalized).toEqual([{ erc20: USDT_MAINNET, confidential: CUSDT_MAINNET, symbol: 'new' }])
  })
})
