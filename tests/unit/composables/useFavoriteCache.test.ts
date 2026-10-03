import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { API_TIMEOUT } from '~/utils/apiPolicy'
import type { CachedFavoriteItem } from '~/types'

const mockPost = vi.fn()

vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: mockPost })
}))

interface PendingCall {
  path: string
  payload: unknown
  config: { timeout?: number } | undefined
  resolve: (v: unknown) => void
  reject: (e: unknown) => void
}

const STUDENT_PID = 'S123456789'

const makeItem = (id: number, videoName: string, courseSeq = 1001, subject = 'SUB-001'): CachedFavoriteItem => ({
  id,
  subject_string: subject,
  course_seq: courseSeq,
  course_name: '高中英文 第一冊',
  video_name: videoName,
  total_length: 100,
  now_length: 10,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z'
} as CachedFavoriteItem)

const ITEM_A = makeItem(1, 'VID_A')
const ITEM_B = makeItem(2, 'VID_B')
const ITEM_C = makeItem(3, 'VID_C', 1002, 'SUB-002')

const okList = (items: CachedFavoriteItem[]) => ({ data: { error_code: 0, data: items } })

// 每個測試都重新載入模組，避免模組層級狀態（isSyncing、favoriteSyncPromise）外洩到其他測試
const load = async () => {
  vi.resetModules()
  const mod = await import('~/composables/useFavoriteCache')
  const { useAuthStore } = await import('~/stores/auth')
  return {
    cache: mod.useFavoriteCache(),
    auth: useAuthStore()
  }
}

// 掃描 localStorage 中所有收藏快取的 key（不解碼內容）
const favoriteCacheKeys = () => {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && k.includes('favorite_cache')) keys.push(k)
  }
  return keys
}

/** 把 promise 的結果包起來，避免「應 resolve 卻 reject」時產生未處理的 rejection 雜訊 */
const outcomeOf = <T>(p: Promise<T>) =>
  p.then(
    (value) => ({ status: 'resolved' as const, value }),
    (error: unknown) => ({ status: 'rejected' as const, error })
  )

describe('useFavoriteCache.forceRefresh', () => {
  let calls: PendingCall[]
  let cache: Awaited<ReturnType<typeof load>>['cache']
  let auth: Awaited<ReturnType<typeof load>>['auth']

  /** 透過公開 API (checkAndRefreshCache) 先把快取種成指定內容 */
  const seedCache = async (items: CachedFavoriteItem[]) => {
    const p = cache.checkAndRefreshCache()
    await flushPromises()
    expect(calls).toHaveLength(1)
    calls[0]!.resolve(okList(items))
    await p
    expect(cache.getAllFavorites()).toEqual(items)
    calls.length = 0
    mockPost.mockClear()
  }

  beforeEach(async () => {
    localStorage.clear()
    mockPost.mockReset()
    calls = []
    mockPost.mockImplementation((path: string, payload: unknown, config?: PendingCall['config']) =>
      new Promise((resolve, reject) => {
        calls.push({ path, payload, config, resolve, reject })
      }))

    const loaded = await load()
    cache = loaded.cache
    auth = loaded.auth
    auth.token = 'test-token'
    auth.user = { studentpid: STUDENT_PID, check: STUDENT_PID } as never
    auth.website = 'superbox'

    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  describe('請求內容', () => {
    it('呼叫 POST /favorite-list/list，body 為 { per_page: 1000 }，timeout 使用 API_TIMEOUT.background', async () => {
      const p = cache.forceRefresh(true)
      await flushPromises()

      expect(calls).toHaveLength(1)
      expect(calls[0]!.path).toBe('/favorite-list/list')
      expect(calls[0]!.payload).toEqual({ per_page: 1000 })
      expect(calls[0]!.config).toEqual(expect.objectContaining({ timeout: API_TIMEOUT.background }))

      calls[0]!.resolve(okList([]))
      await p
    })

    it('非靜默模式也使用相同的請求內容', async () => {
      const p = cache.forceRefresh()
      await flushPromises()

      expect(calls).toHaveLength(1)
      expect(calls[0]!.path).toBe('/favorite-list/list')
      expect(calls[0]!.payload).toEqual({ per_page: 1000 })
      expect(calls[0]!.config).toEqual(expect.objectContaining({ timeout: API_TIMEOUT.background }))

      calls[0]!.resolve(okList([]))
      await p
    })
  })

  describe('不預先清除快取', () => {
    it('請求仍在進行中時，getAllFavorites 仍回傳先前的快取內容', async () => {
      await seedCache([ITEM_A, ITEM_B])

      const p = cache.forceRefresh(true)
      await flushPromises()

      expect(calls).toHaveLength(1)
      expect(cache.getAllFavorites()).toEqual([ITEM_A, ITEM_B])
      expect(cache.getFavoriteVideoNames('SUB-001', 1001)).toEqual(['VID_A', 'VID_B'])
      expect(favoriteCacheKeys()).toHaveLength(1)

      calls[0]!.resolve(okList([ITEM_C]))
      await p
    })

    it('非靜默模式的請求進行中，也仍保留先前的快取內容', async () => {
      await seedCache([ITEM_A])

      const p = cache.forceRefresh()
      await flushPromises()

      expect(cache.getAllFavorites()).toEqual([ITEM_A])

      calls[0]!.resolve(okList([ITEM_B]))
      await p
    })
  })

  describe('成功 (error_code === 0)', () => {
    it('以新清單覆寫快取（不是合併），並 resolve true', async () => {
      await seedCache([ITEM_A, ITEM_B])

      const p = cache.forceRefresh(true)
      await flushPromises()
      calls[0]!.resolve(okList([ITEM_C]))
      const result = await outcomeOf(p)

      expect(result).toEqual({ status: 'resolved', value: true })
      expect(cache.getAllFavorites()).toEqual([ITEM_C])
      expect(cache.getFavoriteVideoNames('SUB-002', 1002)).toEqual(['VID_C'])
      expect(cache.getFavoriteVideoNames('SUB-001', 1001)).toEqual([])
    })

    it('原本沒有快取時，成功後快取被建立並 resolve true', async () => {
      expect(cache.getAllFavorites()).toEqual([])

      const p = cache.forceRefresh()
      await flushPromises()
      calls[0]!.resolve(okList([ITEM_A]))
      const result = await outcomeOf(p)

      expect(result).toEqual({ status: 'resolved', value: true })
      expect(cache.getAllFavorites()).toEqual([ITEM_A])
    })

    it('伺服器回傳空清單 (error_code 0) 時，快取為空陣列並 resolve true', async () => {
      await seedCache([ITEM_A])

      const p = cache.forceRefresh(true)
      await flushPromises()
      calls[0]!.resolve(okList([]))
      const result = await outcomeOf(p)

      expect(result).toEqual({ status: 'resolved', value: true })
      expect(cache.getAllFavorites()).toEqual([])
    })
  })

  describe('失敗：永不 reject，清除快取並 resolve false', () => {
    const rejections: Array<[string, unknown]> = [
      ['逾時 (timeout of 5000ms exceeded)', new Error('timeout of 5000ms exceeded')],
      ['網路錯誤 (ECONNABORTED)', Object.assign(new Error('Network Error'), { code: 'ECONNABORTED' })],
      ['HTTP 500', { response: { status: 500, data: { message: 'Internal Server Error' } } }]
    ]

    it.each(rejections)('請求被拒絕 (%s) 時，resolve false 且快取被清除', async (_name, error) => {
      await seedCache([ITEM_A, ITEM_B])
      expect(favoriteCacheKeys()).toHaveLength(1)

      const p = cache.forceRefresh(true)
      await flushPromises()
      calls[0]!.reject(error)
      const result = await outcomeOf(p)

      expect(result).toEqual({ status: 'resolved', value: false })
      expect(cache.getAllFavorites()).toEqual([])
      expect(cache.getFavoriteVideoNames('SUB-001', 1001)).toEqual([])
      expect(favoriteCacheKeys()).toHaveLength(0)
    })

    it('請求被拒絕且原本就沒有快取時，仍然 resolve false 而不是 reject', async () => {
      const p = cache.forceRefresh()
      await flushPromises()
      calls[0]!.reject(new Error('timeout of 5000ms exceeded'))
      const result = await outcomeOf(p)

      expect(result).toEqual({ status: 'resolved', value: false })
      expect(cache.getAllFavorites()).toEqual([])
      expect(favoriteCacheKeys()).toHaveLength(0)
    })

    it('回應 error_code !== 0 時，resolve false 且快取被清除', async () => {
      await seedCache([ITEM_A, ITEM_B])

      const p = cache.forceRefresh(true)
      await flushPromises()
      calls[0]!.resolve({
        data: { error_code: 1, message: 'SQLSTATE[23000]: raw backend text', data: [ITEM_C] }
      })
      const result = await outcomeOf(p)

      expect(result).toEqual({ status: 'resolved', value: false })
      // 失敗回應中夾帶的 data 不可被寫入快取
      expect(cache.getAllFavorites()).toEqual([])
      expect(favoriteCacheKeys()).toHaveLength(0)
    })

    it('失敗後再次 forceRefresh 成功，快取可以恢復', async () => {
      await seedCache([ITEM_A])

      const failed = cache.forceRefresh(true)
      await flushPromises()
      calls[0]!.reject(new Error('timeout of 5000ms exceeded'))
      expect(await outcomeOf(failed)).toEqual({ status: 'resolved', value: false })
      expect(cache.getAllFavorites()).toEqual([])

      const recovered = cache.forceRefresh(true)
      await flushPromises()
      calls[1]!.resolve(okList([ITEM_B]))
      expect(await outcomeOf(recovered)).toEqual({ status: 'resolved', value: true })
      expect(cache.getAllFavorites()).toEqual([ITEM_B])
    })
  })

  describe('isSyncing', () => {
    describe('靜默模式 forceRefresh(true) 永不改變 isSyncing', () => {
      it('成功：等待中與完成後皆為 false', async () => {
        expect(cache.isSyncing.value).toBe(false)

        const p = cache.forceRefresh(true)
        await flushPromises()
        expect(cache.isSyncing.value).toBe(false)

        calls[0]!.resolve(okList([ITEM_A]))
        await p
        expect(cache.isSyncing.value).toBe(false)
      })

      it('請求被拒絕：等待中與完成後皆為 false', async () => {
        const p = cache.forceRefresh(true)
        await flushPromises()
        expect(cache.isSyncing.value).toBe(false)

        calls[0]!.reject(new Error('timeout of 5000ms exceeded'))
        await outcomeOf(p)
        expect(cache.isSyncing.value).toBe(false)
      })

      it('error_code !== 0：等待中與完成後皆為 false', async () => {
        const p = cache.forceRefresh(true)
        await flushPromises()
        expect(cache.isSyncing.value).toBe(false)

        calls[0]!.resolve({ data: { error_code: 1, message: 'x' } })
        await outcomeOf(p)
        expect(cache.isSyncing.value).toBe(false)
      })
    })

    describe('非靜默模式：等待中為 true，結束後為 false', () => {
      it('成功', async () => {
        expect(cache.isSyncing.value).toBe(false)

        const p = cache.forceRefresh(false)
        await flushPromises()
        expect(cache.isSyncing.value).toBe(true)

        calls[0]!.resolve(okList([ITEM_A]))
        await p
        expect(cache.isSyncing.value).toBe(false)
      })

      it('省略參數時預設為非靜默模式', async () => {
        const p = cache.forceRefresh()
        await flushPromises()
        expect(cache.isSyncing.value).toBe(true)

        calls[0]!.resolve(okList([ITEM_A]))
        await p
        expect(cache.isSyncing.value).toBe(false)
      })

      it('請求被拒絕後 isSyncing 不會卡在 true', async () => {
        const p = cache.forceRefresh(false)
        await flushPromises()
        expect(cache.isSyncing.value).toBe(true)

        calls[0]!.reject(new Error('timeout of 5000ms exceeded'))
        const result = await outcomeOf(p)
        expect(result).toEqual({ status: 'resolved', value: false })
        expect(cache.isSyncing.value).toBe(false)
      })

      it('error_code !== 0 後 isSyncing 不會卡在 true', async () => {
        const p = cache.forceRefresh(false)
        await flushPromises()
        expect(cache.isSyncing.value).toBe(true)

        calls[0]!.resolve({ data: { error_code: 1, message: 'x' } })
        const result = await outcomeOf(p)
        expect(result).toEqual({ status: 'resolved', value: false })
        expect(cache.isSyncing.value).toBe(false)
      })
    })
  })

  describe('checkAndRefreshCache 行為不變 (回歸)', () => {
    it('已有快取時不發出任何請求', async () => {
      await seedCache([ITEM_A])

      await cache.checkAndRefreshCache()

      expect(mockPost).not.toHaveBeenCalled()
      expect(cache.getAllFavorites()).toEqual([ITEM_A])
    })

    it('沒有快取且有 token 時，會請求一次並把結果存入快取', async () => {
      const p = cache.checkAndRefreshCache()
      await flushPromises()

      expect(calls).toHaveLength(1)
      expect(calls[0]!.path).toBe('/favorite-list/list')
      expect(calls[0]!.payload).toEqual({ per_page: 1000 })

      calls[0]!.resolve(okList([ITEM_A, ITEM_B]))
      await p

      expect(cache.getAllFavorites()).toEqual([ITEM_A, ITEM_B])
    })

    it('沒有 token 時不發出請求', async () => {
      auth.token = ''

      await cache.checkAndRefreshCache()

      expect(mockPost).not.toHaveBeenCalled()
      expect(cache.getAllFavorites()).toEqual([])
    })
  })

  describe('請求順序：只有最後發出的請求可以寫入或清除快取', () => {
    // 較舊請求「失敗」的兩種形式 (被拒絕 / error_code !== 0，且失敗回應夾帶的 data 不可被寫入)
    const failures: Array<[string, (call: PendingCall) => void]> = [
      ['請求被拒絕', (call) => call.reject(new Error('timeout of 5000ms exceeded'))],
      ['error_code !== 0', (call) => call.resolve({ data: { error_code: 1, message: 'x', data: [ITEM_A] } })]
    ]

    describe('較舊的請求較晚才結束', () => {
      it('較新的請求先成功，較舊的請求之後才成功：快取維持較新的內容，較舊的呼叫 resolve false', async () => {
        const p1 = outcomeOf(cache.forceRefresh(true))
        const p2 = outcomeOf(cache.forceRefresh(true))
        await flushPromises()
        expect(calls).toHaveLength(2)

        calls[1]!.resolve(okList([ITEM_B]))
        expect(await p2).toEqual({ status: 'resolved', value: true })
        expect(cache.getAllFavorites()).toEqual([ITEM_B])

        // 較舊的請求 (先發出) 最後才回來，不可覆蓋較新的結果
        calls[0]!.resolve(okList([ITEM_A]))
        expect(await p1).toEqual({ status: 'resolved', value: false })
        expect(cache.getAllFavorites()).toEqual([ITEM_B])
        expect(cache.getFavoriteVideoNames('SUB-001', 1001)).toEqual(['VID_B'])
        expect(favoriteCacheKeys()).toHaveLength(1)
      })

      it.each(failures)('較新的請求先成功，較舊的請求之後才失敗 (%s)：快取不會被清除，呼叫 resolve false 且不 reject', async (_name, failLate) => {
        const p1 = outcomeOf(cache.forceRefresh(true))
        const p2 = outcomeOf(cache.forceRefresh(true))
        await flushPromises()
        expect(calls).toHaveLength(2)

        calls[1]!.resolve(okList([ITEM_B]))
        expect(await p2).toEqual({ status: 'resolved', value: true })

        failLate(calls[0]!)
        expect(await p1).toEqual({ status: 'resolved', value: false })

        expect(cache.getAllFavorites()).toEqual([ITEM_B])
        expect(favoriteCacheKeys()).toHaveLength(1)
      })

      it('原本有快取：較新的請求先成功覆寫後，較舊的請求晚到也不會讓舊內容復活', async () => {
        await seedCache([ITEM_C])

        const p1 = outcomeOf(cache.forceRefresh(true))
        const p2 = outcomeOf(cache.forceRefresh(true))
        await flushPromises()

        calls[1]!.resolve(okList([ITEM_B]))
        expect(await p2).toEqual({ status: 'resolved', value: true })
        calls[0]!.resolve(okList([ITEM_A, ITEM_C]))
        expect(await p1).toEqual({ status: 'resolved', value: false })

        expect(cache.getAllFavorites()).toEqual([ITEM_B])
      })
    })

    describe('較舊的請求先結束 (較新的請求仍在進行中)', () => {
      it('較舊的請求先成功：不寫入，快取保留原內容；較新的請求之後成功才寫入', async () => {
        await seedCache([ITEM_C])

        const p1 = outcomeOf(cache.forceRefresh(true))
        const p2 = outcomeOf(cache.forceRefresh(true))
        await flushPromises()
        expect(calls).toHaveLength(2)

        calls[0]!.resolve(okList([ITEM_A]))
        expect(await p1).toEqual({ status: 'resolved', value: false })
        // 較舊的請求不可寫入：仍是原本的內容，而不是 A
        expect(cache.getAllFavorites()).toEqual([ITEM_C])

        calls[1]!.resolve(okList([ITEM_B]))
        expect(await p2).toEqual({ status: 'resolved', value: true })
        expect(cache.getAllFavorites()).toEqual([ITEM_B])
      })

      it.each(failures)('較舊的請求先失敗 (%s)：不清除快取；較新的請求之後成功才寫入', async (_name, failEarly) => {
        await seedCache([ITEM_C])

        const p1 = outcomeOf(cache.forceRefresh(true))
        const p2 = outcomeOf(cache.forceRefresh(true))
        await flushPromises()
        expect(calls).toHaveLength(2)

        failEarly(calls[0]!)
        expect(await p1).toEqual({ status: 'resolved', value: false })
        // 較舊的請求失敗不可清除快取：較新的請求還沒結束，原內容仍在
        expect(cache.getAllFavorites()).toEqual([ITEM_C])
        expect(favoriteCacheKeys()).toHaveLength(1)

        calls[1]!.resolve(okList([ITEM_B]))
        expect(await p2).toEqual({ status: 'resolved', value: true })
        expect(cache.getAllFavorites()).toEqual([ITEM_B])
      })
    })

    describe('最後發出的請求失敗時仍會清除快取', () => {
      it('單一 forceRefresh(true) 被拒絕：清除快取並 resolve false', async () => {
        await seedCache([ITEM_A, ITEM_B])

        const p = cache.forceRefresh(true)
        await flushPromises()
        calls[0]!.reject(new Error('timeout of 5000ms exceeded'))
        const result = await outcomeOf(p)

        expect(result).toEqual({ status: 'resolved', value: false })
        expect(cache.getAllFavorites()).toEqual([])
        expect(favoriteCacheKeys()).toHaveLength(0)
      })

      it.each(failures)('較舊的請求先成功 (被捨棄)，最後發出的請求之後失敗 (%s)：快取被清除，resolve false', async (_name, failLatest) => {
        await seedCache([ITEM_C])

        const p1 = outcomeOf(cache.forceRefresh(true))
        const p2 = outcomeOf(cache.forceRefresh(true))
        await flushPromises()

        calls[0]!.resolve(okList([ITEM_A]))
        expect(await p1).toEqual({ status: 'resolved', value: false })
        expect(cache.getAllFavorites()).toEqual([ITEM_C])

        failLatest(calls[1]!)
        expect(await p2).toEqual({ status: 'resolved', value: false })
        expect(cache.getAllFavorites()).toEqual([])
        expect(favoriteCacheKeys()).toHaveLength(0)
      })

      it('較新的請求失敗並清除快取之後，較舊的請求才成功：快取仍是空的 (舊內容不可復活)', async () => {
        await seedCache([ITEM_C])

        const p1 = outcomeOf(cache.forceRefresh(true))
        const p2 = outcomeOf(cache.forceRefresh(true))
        await flushPromises()

        calls[1]!.reject(new Error('timeout of 5000ms exceeded'))
        expect(await p2).toEqual({ status: 'resolved', value: false })
        expect(cache.getAllFavorites()).toEqual([])

        calls[0]!.resolve(okList([ITEM_A]))
        expect(await p1).toEqual({ status: 'resolved', value: false })
        expect(cache.getAllFavorites()).toEqual([])
        expect(favoriteCacheKeys()).toHaveLength(0)
      })
    })

    describe('checkAndRefreshCache 與 forceRefresh 的請求互相算作「較新 / 較舊」', () => {
      it('checkAndRefreshCache 先發出、forceRefresh 後發出：forceRefresh 的結果為準，晚到的 checkAndRefreshCache 回應不寫入', async () => {
        // 原本沒有快取，checkAndRefreshCache 會發出請求
        const check = cache.checkAndRefreshCache()
        const p = outcomeOf(cache.forceRefresh(true))
        await flushPromises()
        expect(calls).toHaveLength(2)

        calls[1]!.resolve(okList([ITEM_B]))
        expect(await p).toEqual({ status: 'resolved', value: true })
        expect(cache.getAllFavorites()).toEqual([ITEM_B])

        calls[0]!.resolve(okList([ITEM_A]))
        await check
        expect(cache.getAllFavorites()).toEqual([ITEM_B])
        expect(cache.isSyncing.value).toBe(false)
      })

      it('forceRefresh 先發出、checkAndRefreshCache 後發出：checkAndRefreshCache 的結果為準，晚到的 forceRefresh 回應不寫入', async () => {
        const p = outcomeOf(cache.forceRefresh(true))
        const check = cache.checkAndRefreshCache()
        await flushPromises()
        expect(calls).toHaveLength(2)

        calls[1]!.resolve(okList([ITEM_B]))
        await check
        expect(cache.getAllFavorites()).toEqual([ITEM_B])

        calls[0]!.resolve(okList([ITEM_A]))
        expect(await p).toEqual({ status: 'resolved', value: false })
        expect(cache.getAllFavorites()).toEqual([ITEM_B])
        expect(cache.isSyncing.value).toBe(false)
      })

      it('checkAndRefreshCache 先發出、forceRefresh 後發出且 forceRefresh 先失敗：快取被清除，晚到的 checkAndRefreshCache 回應不會寫回', async () => {
        const check = cache.checkAndRefreshCache()
        const p = outcomeOf(cache.forceRefresh(true))
        await flushPromises()
        expect(calls).toHaveLength(2)

        calls[1]!.reject(new Error('timeout of 5000ms exceeded'))
        expect(await p).toEqual({ status: 'resolved', value: false })

        calls[0]!.resolve(okList([ITEM_A]))
        await check
        expect(cache.getAllFavorites()).toEqual([])
        expect(favoriteCacheKeys()).toHaveLength(0)
      })
    })
  })

  describe('localStorage 本身丟出例外時，forceRefresh 仍不 reject', () => {
    // 對 Storage.prototype 做 spy；toHaveBeenCalled 確認 spy 真的被觸發，避免 happy-dom 的 Storage 繞過 spy 造成空洞的通過
    it.each([[true], [false]])('寫入快取時 setItem 丟出例外 (isSilent=%s)：resolve false，isSyncing 不會卡住', async (isSilent) => {
      const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError')
      })
      try {
        const p = cache.forceRefresh(isSilent)
        await flushPromises()
        calls[0]!.resolve(okList([ITEM_A]))
        const result = await outcomeOf(p)

        expect(setItemSpy).toHaveBeenCalled()
        expect(result).toEqual({ status: 'resolved', value: false })
        expect(cache.isSyncing.value).toBe(false)
      } finally {
        setItemSpy.mockRestore()
      }
    })

    it('請求被拒絕後清除快取時 removeItem 丟出例外：仍 resolve false', async () => {
      await seedCache([ITEM_A])
      const removeItemSpy = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
        throw new Error('storage unavailable')
      })
      try {
        const p = cache.forceRefresh(true)
        await flushPromises()
        calls[0]!.reject(new Error('timeout of 5000ms exceeded'))
        const result = await outcomeOf(p)

        expect(removeItemSpy).toHaveBeenCalled()
        expect(result).toEqual({ status: 'resolved', value: false })
      } finally {
        removeItemSpy.mockRestore()
      }
    })

    it('回應 error_code !== 0 後清除快取時 removeItem 丟出例外：仍 resolve false (非靜默模式 isSyncing 也會復原)', async () => {
      await seedCache([ITEM_A])
      const removeItemSpy = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
        throw new Error('storage unavailable')
      })
      try {
        const p = cache.forceRefresh(false)
        await flushPromises()
        expect(cache.isSyncing.value).toBe(true)
        calls[0]!.resolve({ data: { error_code: 1, message: 'x' } })
        const result = await outcomeOf(p)

        expect(removeItemSpy).toHaveBeenCalled()
        expect(result).toEqual({ status: 'resolved', value: false })
        expect(cache.isSyncing.value).toBe(false)
      } finally {
        removeItemSpy.mockRestore()
      }
    })

    it('spy 還原後行為恢復正常：下一次 forceRefresh 可成功寫入', async () => {
      const setItemSpy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError')
      })
      const failed = cache.forceRefresh(true)
      await flushPromises()
      calls[0]!.resolve(okList([ITEM_A]))
      expect(await outcomeOf(failed)).toEqual({ status: 'resolved', value: false })
      setItemSpy.mockRestore()

      const recovered = cache.forceRefresh(true)
      await flushPromises()
      calls[1]!.resolve(okList([ITEM_B]))
      expect(await outcomeOf(recovered)).toEqual({ status: 'resolved', value: true })
      expect(cache.getAllFavorites()).toEqual([ITEM_B])
    })
  })
})
