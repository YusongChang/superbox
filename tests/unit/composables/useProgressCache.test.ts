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

describe('useProgressCache sessionStorage 暫存與本地進度合併', () => {
  const STUDENT = 'S123456789'
  const KEY = `superbox_progress_cache_${STUDENT}`

  const loadWithAuth = async () => {
    vi.resetModules()
    const mod = await import('~/composables/useProgressCache')
    const { useAuthStore } = await import('~/stores/auth')
    const auth = useAuthStore()
    auth.token = 'test-token'
    auth.user = { studentpid: STUDENT, check: STUDENT } as never
    auth.website = 'superbox'
    return { cache: mod.useProgressCache(), clearProgressCache: mod.clearProgressCache, auth }
  }

  // 可手動決定何時回應的請求
  const deferredResponse = () => {
    let resolve!: (v: unknown) => void
    const promise = new Promise((r) => { resolve = r })
    mockPost.mockReturnValue(promise)
    return resolve
  }

  beforeEach(() => {
    mockPost.mockReset()
    sessionStorage.clear()
    vi.useFakeTimers()
    vi.setSystemTime(T0)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    sessionStorage.clear()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('抓取成功後寫入 sessionStorage（鍵名含品牌與帳號）', async () => {
    mockPost.mockResolvedValue(okResponse([recordA]))
    const { cache } = await loadWithAuth()

    await cache.checkAndRefreshCache()

    expect(JSON.parse(sessionStorage.getItem(KEY)!)).toEqual([recordA])
  })

  it('重新整理：先以暫存顯示舊進度，背景請求完成後自動更新為最新進度，且仍會發出請求', async () => {
    sessionStorage.setItem(KEY, JSON.stringify([{ ...recordA, now_length: 10 }]))
    const resolve = deferredResponse()
    const { cache } = await loadWithAuth()

    const p = cache.checkAndRefreshCache()
    // 請求尚未回應：已可使用暫存資料
    expect(cache.getVideoProgress(1, 'A')?.now_length).toBe(10)
    expect(cache.isProgressSyncing.value).toBe(true)
    expect(mockPost).toHaveBeenCalledTimes(1)

    resolve(okResponse([{ ...recordA, now_length: 60 }]))
    await p

    expect(cache.getVideoProgress(1, 'A')?.now_length).toBe(60)
    expect(JSON.parse(sessionStorage.getItem(KEY)!)[0].now_length).toBe(60)
  })

  it('請求期間在本地更新的進度，不會被較早發出的回應蓋掉', async () => {
    const resolve = deferredResponse()
    const { cache } = await loadWithAuth()

    const p = cache.checkAndRefreshCache()
    vi.setSystemTime(new Date(T0.getTime() + 2 * SEC))
    cache.updateVideoProgress(1, 'A', 100, 80) // 請求在途中又看了一段
    resolve(okResponse([{ ...recordA, now_length: 10 }, { course_seq: 2, video_name: 'B', total_length: 50, now_length: 5 }]))
    await p

    expect(cache.getVideoProgress(1, 'A')?.now_length).toBe(80)
    expect(cache.getVideoProgress(2, 'B')?.now_length).toBe(5) // 其他紀錄仍以伺服器為準
  })

  it('請求期間在本地新增、回應尚未包含的紀錄會保留', async () => {
    const resolve = deferredResponse()
    const { cache } = await loadWithAuth()

    const p = cache.checkAndRefreshCache()
    vi.setSystemTime(new Date(T0.getTime() + SEC))
    cache.updateVideoProgress(9, 'NEW', 200, 20)
    resolve(okResponse([recordA]))
    await p

    expect(cache.getVideoProgress(9, 'NEW')?.now_length).toBe(20)
    expect(cache.getVideoProgress(1, 'A')).not.toBeNull()
  })

  it('請求發出前的本地更新已包含在伺服器資料中，以伺服器回應為準', async () => {
    mockPost.mockResolvedValue(okResponse([{ ...recordA, now_length: 30 }]))
    const { cache } = await loadWithAuth()

    cache.updateVideoProgress(1, 'A', 100, 20)
    vi.setSystemTime(new Date(T0.getTime() + 10 * SEC))
    await cache.checkAndRefreshCache()

    expect(cache.getVideoProgress(1, 'A')?.now_length).toBe(30)
  })

  it('updateVideoProgress 會即時寫入 sessionStorage', async () => {
    const { cache } = await loadWithAuth()

    cache.updateVideoProgress(1, 'A', 100, 40)

    expect(JSON.parse(sessionStorage.getItem(KEY)!)).toEqual([
      { course_seq: 1, video_name: 'A', total_length: 100, now_length: 40 }
    ])
  })

  it('請求期間登出（token 變更）：捨棄回應，不寫回舊帳號資料', async () => {
    const resolve = deferredResponse()
    const { cache, auth } = await loadWithAuth()

    const p = cache.checkAndRefreshCache()
    auth.token = null
    resolve(okResponse([recordA]))
    await p

    expect(cache.progressData.value).toEqual([])
    expect(sessionStorage.getItem(KEY)).toBeNull()
    expect(cache.isProgressSyncing.value).toBe(false)
  })

  it('clearProgressCache 清空記憶體並移除 sessionStorage 暫存，之後會重新抓取', async () => {
    mockPost.mockResolvedValue(okResponse([recordA]))
    const { cache, clearProgressCache } = await loadWithAuth()
    await cache.checkAndRefreshCache()
    expect(sessionStorage.getItem(KEY)).not.toBeNull()

    clearProgressCache()

    expect(cache.progressData.value).toEqual([])
    expect(sessionStorage.getItem(KEY)).toBeNull()
    await cache.checkAndRefreshCache()
    expect(mockPost).toHaveBeenCalledTimes(2) // 新鮮期也被重置
  })

  it('暫存資料損毀時移除並照常抓取', async () => {
    sessionStorage.setItem(KEY, '{not json')
    mockPost.mockResolvedValue(okResponse([recordA]))
    const { cache } = await loadWithAuth()

    await cache.checkAndRefreshCache()

    expect(cache.progressData.value).toEqual([recordA])
  })

  it('尚未登入（無帳號）時不讀寫 sessionStorage', async () => {
    mockPost.mockResolvedValue(okResponse([recordA]))
    const { cache, auth } = await loadWithAuth()
    auth.user = null as never

    await cache.checkAndRefreshCache()

    expect(sessionStorage.length).toBe(0)
  })
})
