import { describe, it, expect, vi } from 'vitest'
import { API_TIMEOUT, isRetryableNetworkError, withNetworkRetry } from '~/utils/apiPolicy'

const axiosError = (code?: string, response?: { status: number }) =>
  Object.assign(new Error('x'), { isAxiosError: true, code, response })

describe('API_TIMEOUT', () => {
  it('逾時分級為 critical 8000 / background 5000 / ai 30000', () => {
    expect(API_TIMEOUT).toEqual({ critical: 8000, background: 5000, ai: 30000 })
  })
})

describe('isRetryableNetworkError', () => {
  it.each(['ERR_NETWORK', 'ECONNABORTED', 'ETIMEDOUT'])(
    '無 response 且 code 為 %s 時回傳 true',
    (code) => {
      expect(isRetryableNetworkError(axiosError(code))).toBe(true)
    }
  )

  it.each([404, 500])('有 response（status %i）時回傳 false', (status) => {
    expect(isRetryableNetworkError(axiosError(undefined, { status }))).toBe(false)
  })

  it('ERR_CANCELED 且無 response 時回傳 false', () => {
    expect(isRetryableNetworkError(axiosError('ERR_CANCELED'))).toBe(false)
  })

  it('非 axios 錯誤、null、undefined、字串皆回傳 false', () => {
    expect(isRetryableNetworkError(new Error('業務錯誤'))).toBe(false)
    expect(isRetryableNetworkError(null)).toBe(false)
    expect(isRetryableNetworkError(undefined)).toBe(false)
    expect(isRetryableNetworkError('ERR_NETWORK')).toBe(false)
  })
})

describe('withNetworkRetry', () => {
  it('第一次成功：回傳值正確，fn 只呼叫 1 次', async () => {
    const fn = vi.fn().mockResolvedValue('ok')
    await expect(withNetworkRetry(fn)).resolves.toBe('ok')
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('第一次網路錯誤、第二次成功：回傳第二次的值，fn 呼叫 2 次', async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce(axiosError('ERR_NETWORK'))
      .mockResolvedValueOnce('second')
    await expect(withNetworkRetry(fn)).resolves.toBe('second')
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('兩次都網路錯誤（預設 retries）：丟出第二次的錯誤，fn 呼叫 2 次', async () => {
    const first = axiosError('ERR_NETWORK')
    const second = axiosError('ETIMEDOUT')
    const fn = vi.fn().mockRejectedValueOnce(first).mockRejectedValueOnce(second)
    await expect(withNetworkRetry(fn)).rejects.toBe(second)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('404 axios 錯誤：立即丟出，fn 呼叫 1 次', async () => {
    const err = axiosError(undefined, { status: 404 })
    const fn = vi.fn().mockRejectedValue(err)
    await expect(withNetworkRetry(fn)).rejects.toBe(err)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('業務錯誤：立即丟出，fn 呼叫 1 次', async () => {
    const err = new Error('業務錯誤')
    const fn = vi.fn().mockRejectedValue(err)
    await expect(withNetworkRetry(fn)).rejects.toBe(err)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('retries = 0 且網路錯誤：丟出，fn 呼叫 1 次', async () => {
    const err = axiosError('ERR_NETWORK')
    const fn = vi.fn().mockRejectedValue(err)
    await expect(withNetworkRetry(fn, 0)).rejects.toBe(err)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('retries = 2，前兩次網路錯誤、第三次成功：成功，fn 呼叫 3 次', async () => {
    const fn = vi.fn()
      .mockRejectedValueOnce(axiosError('ERR_NETWORK'))
      .mockRejectedValueOnce(axiosError('ECONNABORTED'))
      .mockResolvedValueOnce('third')
    await expect(withNetworkRetry(fn, 2)).resolves.toBe('third')
    expect(fn).toHaveBeenCalledTimes(3)
  })
})
