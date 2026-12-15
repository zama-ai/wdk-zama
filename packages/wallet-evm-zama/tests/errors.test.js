import { describe, expect, test } from '@jest/globals'
import { MaximumFeeExceededError } from '@tetherto/wdk-wallet'
import { InsufficientConfidentialBalanceError, ZamaError } from '@zama-fhe/sdk'

import { ZamaWdkError, toWdkError } from '../src/errors.js'

const TOKEN = '0x4E7B06D78965594eB5EF5414c357ca21E1554491'

describe('toWdkError', () => {
  test('maps an insufficient balance to a user-actionable error without amounts', () => {
    const sdkError = new InsufficientConfidentialBalanceError('Insufficient confidential balance: requested 1000000, available 250000 (token: 0xabc)', { requested: 1_000_000n, available: 250_000n, token: TOKEN })

    const mapped = toWdkError(sdkError)

    expect(mapped).toBeInstanceOf(ZamaWdkError)
    expect(mapped.isUserActionable).toBe(true)
    expect(mapped.cause).toBe(sdkError)
    expect(mapped.code).toBe(sdkError.code)
    expect(mapped.message).not.toMatch(/1000000|250000|0xabc/)
  })

  test('falls back to a generic message for other SDK codes', () => {
    const mapped = toWdkError(new ZamaError('CONFIGURATION_ERROR', 'secret handle 0xdeadbeef'))

    expect(mapped).toBeInstanceOf(ZamaWdkError)
    expect(mapped.message).toContain('CONFIGURATION_ERROR')
    expect(mapped.message).not.toContain('0xdeadbeef')
  })

  test('returns WDK errors found in the cause chain', () => {
    const wdkError = new MaximumFeeExceededError('too expensive')
    const wrapped = new ZamaError('TRANSACTION_REVERTED', 'wrapped', { cause: new Error('middle', { cause: wdkError }) })

    expect(toWdkError(wrapped)).toBe(wdkError)
    expect(toWdkError(wdkError)).toBe(wdkError)
  })

  test('returns unrelated errors unchanged', () => {
    const error = new TypeError('oops')

    expect(toWdkError(error)).toBe(error)
    expect(toWdkError('string')).toBe('string')
  })
})
