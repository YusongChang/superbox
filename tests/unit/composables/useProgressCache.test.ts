import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockPost = vi.fn()

vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: mockPost })
}))

const T0 = new Date('2026-01-01T00:00:00Z')
const SEC = 1000

const recordA = { course_seq: 1, video_name: 'A', total_length: 100, now_length: 10, course_name: 'CourseA' }

const okResponse = (data: unknown[]) => ({ data: { error_code: 0, data } })

const load = async () => {
  vi.resetModules()
  const mod = await import('~/composables/useProgressCache')
  return mod.useProgressCache()
}

describe('useProgressCache 新鮮期與失敗處理', () => {
  beforeEach(() => {
    mockPost.mockReset()
    vi.useFakeTimers()
    vi.setSystemTime(T0)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('測試環境為瀏覽器端 (import.meta.client 為 true)', () => {
    expect(import.meta.client).toBe(true)
  })

  it('1. 首次呼叫會請求 /play-record/list 並寫入 progressData', async () => {
    mockPost.mockResolvedValue(okResponse([recordA]))
    const cache = await load()

    await cache.checkAndRefreshCache()

    expect(mockPost).toHaveBeenCalledTimes(1)
    const [path, body, options] = mockPost.mock.calls[0]!
    expect(path).toBe('/play-record/list')
    expect(body).toEqual({ per_page: 3000 })
    expect(options).toEqual(expect.objectContaining({ timeout: 5000 }))
    expect(cache.progressData.value).toEqual([recordA])
  })

  it('2. 成功後 4 分 59 秒內再次呼叫不重抓', async () => {
    mockPost.mockResolvedValue(okResponse([recordA]))
    const cache = await load()

    await cache.checkAndRefreshCache()
    vi.setSystemTime(new Date(T0.getTime() + (4 * 60 + 59) * SEC))
    await cache.checkAndRefreshCache()

    expect(mockPost).toHaveBeenCalledTimes(1)
  })

  it('3. 成功後 5 分 01 秒再次呼叫會重抓', async () => {
    mockPost.mockResolvedValue(okResponse([recordA]))
    const cache = await load()

    await cache.checkAndRefreshCache()
    vi.setSystemTime(new Date(T0.getTime() + (5 * 60 + 1) * SEC))
    await cache.checkAndRefreshCache()

    expect(mockPost).toHaveBeenCalledTimes(2)
  })

  it('4. force=true 即使在新鮮期內也會重抓', async () => {
    mockPost.mockResolvedValue(okResponse([recordA]))
    const cache = await load()

    await cache.checkAndRefreshCache()
    await cache.checkAndRefreshCache(true)

    expect(mockPost).toHaveBeenCalledTimes(2)
  })

  it('5. force 重抓遇到例外時保留既有資料 (含本地新增的 B)', async () => {
    mockPost.mockResolvedValueOnce(okResponse([recordA]))
    const cache = await load()
    await cache.checkAndRefreshCache()
    cache.updateVideoProgress(2, 'B', 200, 20)

    mockPost.mockRejectedValueOnce(new Error('network'))
    await cache.checkAndRefreshCache(true)

    expect(cache.getVideoProgress(1, 'A')).not.toBeNull()
    expect(cache.getVideoProgress(2, 'B')).not.toBeNull()
    expect(cache.progressData.value).toHaveLength(2)
    expect(cache.isProgressSyncing.value).toBe(false)
  })

  it('6. force 重抓回 error_code 非 0 時資料不變，且不重置新鮮期', async () => {
    mockPost.mockResolvedValueOnce(okResponse([recordA]))
    const cache = await load()
    await cache.checkAndRefreshCache()

    mockPost.mockResolvedValueOnce({ data: { error_code: 1 } })
    await cache.checkAndRefreshCache(true)
    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(cache.progressData.value).toEqual([recordA])

    // 之前的成功仍在新鮮期內，不帶 force 不應重抓
    await cache.checkAndRefreshCache()
    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(cache.progressData.value).toEqual([recordA])
  })

  it('7. 首次失敗不更新新鮮期，立即再呼叫會重新請求', async () => {
    mockPost.mockRejectedValueOnce(new Error('network'))
    mockPost.mockResolvedValueOnce(okResponse([recordA]))
    const cache = await load()

    await cache.checkAndRefreshCache()
    await cache.checkAndRefreshCache()

    expect(mockPost).toHaveBeenCalledTimes(2)
    expect(cache.progressData.value).toEqual([recordA])
  })

  it('8. 同時呼叫兩次只會送出一次請求', async () => {
    let resolvePost!: (v: unknown) => void
    mockPost.mockReturnValue(new Promise((resolve) => { resolvePost = resolve }))
    const cache = await load()

    const p1 = cache.checkAndRefreshCache()
    const p2 = cache.checkAndRefreshCache()
    resolvePost(okResponse([recordA]))
    await Promise.all([p1, p2])

    expect(mockPost).toHaveBeenCalledTimes(1)
    expect(cache.progressData.value).toEqual([recordA])
  })

  it('9. 回傳物件不含 fetchSingleVideoProgress', async () => {
    const cache = await load()

    expect(cache).not.toHaveProperty('fetchSingleVideoProgress')
    expect(cache).toHaveProperty('checkAndRefreshCache')
    expect(cache).toHaveProperty('getVideoProgress')
    expect(cache).toHaveProperty('getCourseName')
    expect(cache).toHaveProperty('updateVideoProgress')
    expect(cache).toHaveProperty('isProgressSyncing')
    expect(cache).toHaveProperty('progressData')
  })
})
