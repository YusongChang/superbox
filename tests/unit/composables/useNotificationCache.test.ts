import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import LZString from 'lz-string'
import type { ApiNotificationItem } from '~/types'

// 系統邊界：主後端 API client 與雲端已讀服務（axios）。不 mock cloudRead 本身，
// 讓 private_push 的 GET 解析與 POST 內容在同一個切點一起驗證。
const mocks = vi.hoisted(() => ({
  backendPost: vi.fn(),
  readGet: vi.fn(),
  readPost: vi.fn(),
}))

vi.mock('~/composables/useBackendApi', () => ({
  useBackendApi: () => ({ post: mocks.backendPost })
}))

vi.mock('axios', () => ({
  default: {
    create: () => ({ get: mocks.readGet, post: mocks.readPost })
  }
}))

const STUDENT_PID = 'S123456789'

const makePush = (id: number, extra: Partial<ApiNotificationItem> = {}): ApiNotificationItem => ({
  id,
  title: `推播 ${id}`,
  body: '內容',
  status: 'success',
  error_code: 0,
  message: '',
  azure_status: 200,
  created_at: '2026-11-17 10:00:00',
  ...extra
})

/** 私訊推播：notificationId 有值 */
const makePrivate = (id: number, notificationId: number | string) =>
  makePush(id, { notificationId })

const listResponse = (list: ApiNotificationItem[]) => ({
  data: {
    success: true,
    message: '',
    data: { list, pagination: { current_page: 1, per_page: 20, total: list.length, last_page: 1 } }
  }
})

/** 非重試型錯誤，避免測試等待重試間隔 */
const nonRetryableError = () => ({
  response: { status: 500, data: { message: 'DB_ERROR', retryable: false, request_id: 'req-1' } }
})

// 每個測試都重新載入模組，避免模組層級單例狀態（已讀對照表、initPromise）外洩
const load = async () => {
  vi.resetModules()
  const mod = await import('~/composables/useNotificationCache')
  const { useAuthStore } = await import('~/stores/auth')
  const auth = useAuthStore()
  auth.token = 'test-token'
  auth.user = { studentpid: STUDENT_PID, check: STUDENT_PID } as never
  auth.website = 'superbox'
  return { cache: mod.useNotificationCache(), clearCache: mod.clearNotificationReadCache, auth }
}

const readCacheKeys = () => {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && k.includes('notification_read_status')) keys.push(k)
  }
  return keys
}

describe('useNotificationCache：私訊推播已讀', () => {
  beforeEach(() => {
    localStorage.clear()
    mocks.backendPost.mockReset()
    mocks.readGet.mockReset()
    mocks.readPost.mockReset()
    mocks.readPost.mockResolvedValue({ data: { success: true } })
    mocks.readGet.mockResolvedValue({ data: { announcement: [], push: [], private_push: [] } })
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  describe('已讀身分判定與送出內容', () => {
    it.each([
      ['null', null],
      ['欄位不存在', undefined],
      ['空字串', ''],
      ['純空白', '  '],
      ['0', 0],
      ["字串 '0'", '0'],
    ])('notificationId 為 %s 時是一般推播，送出 type=push 與項目 id', async (_label, value) => {
      const { cache } = await load()
      const item = makePush(7, value === undefined ? {} : { notificationId: value as never })

      await cache.markAsRead(item)

      expect(mocks.readPost).toHaveBeenCalledTimes(1)
      expect(mocks.readPost).toHaveBeenCalledWith('/reads', { type: 'push', id: '7' })
      expect(cache.isRead(item)).toBe(true)
    })

    it('notificationId 為數字時送出 type=private_push 與 notificationId 字串', async () => {
      const { cache } = await load()
      const item = makePrivate(7, 123)

      await cache.markAsRead(item)

      expect(mocks.readPost).toHaveBeenCalledWith('/reads', { type: 'private_push', id: '123' })
      expect(cache.isRead(item)).toBe(true)
    })

    it('notificationId 為字串時同樣送出 type=private_push', async () => {
      const { cache } = await load()

      await cache.markAsRead(makePrivate(7, '456'))

      expect(mocks.readPost).toHaveBeenCalledWith('/reads', { type: 'private_push', id: '456' })
    })

    it('已讀項目再次標記時不會送出請求', async () => {
      const { cache } = await load()
      const item = makePrivate(7, 123)

      await cache.markAsRead(item)
      await cache.markAsRead(item)

      expect(mocks.readPost).toHaveBeenCalledTimes(1)
    })
  })

  describe('一般推播與私訊推播的已讀隔離（撞號）', () => {
    it('一般推播 id=123 已讀時，notificationId=123 的私訊推播仍是未讀', async () => {
      const { cache } = await load()
      const normal = makePush(123)
      const priv = makePrivate(999, 123)

      await cache.markAsRead(normal)

      expect(cache.isRead(normal)).toBe(true)
      expect(cache.isRead(priv)).toBe(false)
    })

    it('私訊推播 notificationId=123 已讀時，id=123 的一般推播仍是未讀', async () => {
      const { cache } = await load()
      const normal = makePush(123)
      const priv = makePrivate(999, 123)

      await cache.markAsRead(priv)

      expect(cache.isRead(priv)).toBe(true)
      expect(cache.isRead(normal)).toBe(false)
    })

    it('私訊推播的已讀與其列表項目 id 無關，只看 notificationId', async () => {
      const { cache } = await load()

      await cache.markAsRead(makePrivate(1, 500))

      // 列表 id 不同、notificationId 相同 → 視為同一則私訊推播
      expect(cache.isRead(makePrivate(2, 500))).toBe(true)
    })
  })

  describe('雲端同步', () => {
    it('GET 回傳 private_push 時，只有對應的私訊推播變為已讀', async () => {
      mocks.readGet.mockResolvedValue({ data: { announcement: [], push: [], private_push: ['123'] } })
      const { cache } = await load()
      const normal = makePush(123)
      const priv = makePrivate(999, 123)

      await cache.syncCloudReads()

      expect(cache.isRead(priv)).toBe(true)
      expect(cache.isRead(normal)).toBe(false)
    })

    it('GET 回傳 push 時，只有對應的一般推播變為已讀', async () => {
      mocks.readGet.mockResolvedValue({ data: { announcement: [], push: ['123'], private_push: [] } })
      const { cache } = await load()

      await cache.syncCloudReads()

      expect(cache.isRead(makePush(123))).toBe(true)
      expect(cache.isRead(makePrivate(999, 123))).toBe(false)
    })

    it('GET 回應缺少 private_push 欄位時不出錯，視為空陣列', async () => {
      mocks.readGet.mockResolvedValue({ data: { announcement: [], push: ['1'] } })
      const { cache } = await load()

      await expect(cache.syncCloudReads()).resolves.toBeUndefined()
      expect(cache.isRead(makePush(1))).toBe(true)
      expect(cache.isRead(makePrivate(2, 1))).toBe(false)
    })

    it('GET 失敗時保留本機已讀狀態，不會全部變回未讀', async () => {
      const { cache } = await load()
      const priv = makePrivate(1, 123)
      const normal = makePush(2)
      await cache.markAsRead(priv)
      await cache.markAsRead(normal)

      mocks.readGet.mockRejectedValue(nonRetryableError())
      await cache.syncCloudReads()

      expect(cache.isRead(priv)).toBe(true)
      expect(cache.isRead(normal)).toBe(true)
    })
  })

  describe('寫入失敗回滾', () => {
    it('私訊推播寫入最終失敗時回滾為未讀，重新載入本機快取後也是未讀', async () => {
      mocks.readPost.mockRejectedValue(nonRetryableError())
      const { cache } = await load()
      const priv = makePrivate(1, 123)

      await cache.markAsRead(priv)

      expect(cache.isRead(priv)).toBe(false)
      cache.loadReadStatus()
      expect(cache.isRead(priv)).toBe(false)
    })
  })

  describe('批次標記', () => {
    it('混合兩種推播時，每筆都送出正確的 type 與 ID，已讀項目不重送', async () => {
      const { cache } = await load()
      const alreadyRead = makePush(1)
      await cache.markAsRead(alreadyRead)
      mocks.readPost.mockClear()

      await cache.markMultipleAsRead([alreadyRead, makePush(2), makePrivate(3, 300), makePrivate(4, '400')])

      const bodies = mocks.readPost.mock.calls.map(c => c[1])
      expect(bodies).toHaveLength(3)
      expect(bodies).toEqual(expect.arrayContaining([
        { type: 'push', id: '2' },
        { type: 'private_push', id: '300' },
        { type: 'private_push', id: '400' },
      ]))
    })

    it('單筆失敗不影響其他筆', async () => {
      mocks.readPost.mockImplementation((_path: string, body: { type: string; id: string }) =>
        body.id === '300' ? Promise.reject(nonRetryableError()) : Promise.resolve({ data: { success: true } }))
      const { cache } = await load()
      const ok = makePush(2)
      const fail = makePrivate(3, 300)
      const ok2 = makePrivate(4, 400)

      await cache.markMultipleAsRead([ok, fail, ok2])

      expect(cache.isRead(ok)).toBe(true)
      expect(cache.isRead(fail)).toBe(false)
      expect(cache.isRead(ok2)).toBe(true)
    })
  })

  describe('hasUnread', () => {
    it('只剩一則未讀私訊推播時為 true，全部讀完後為 false', async () => {
      mocks.backendPost.mockResolvedValue(listResponse([makePush(1), makePrivate(2, 200)]))
      const { cache } = await load()
      await cache.fetchNotifications()

      await cache.markAsRead(makePush(1))
      expect(cache.hasUnread.value).toBe(true)

      await cache.markAsRead(makePrivate(2, 200))
      expect(cache.hasUnread.value).toBe(false)
    })

    it('一般推播 id 與未讀私訊的 notificationId 相同時，不會被誤判為全部已讀', async () => {
      mocks.backendPost.mockResolvedValue(listResponse([makePush(5), makePrivate(6, 5)]))
      const { cache } = await load()
      await cache.fetchNotifications()

      await cache.markAsRead(makePush(5))

      expect(cache.hasUnread.value).toBe(true)
    })
  })

  describe('本機快取', () => {
    it('重新載入模組後，從 localStorage 讀回兩種推播的已讀狀態', async () => {
      const first = await load()
      await first.cache.markAsRead(makePush(1))
      await first.cache.markAsRead(makePrivate(2, 200))

      const second = await load()
      second.cache.loadReadStatus()

      expect(second.cache.isRead(makePush(1))).toBe(true)
      expect(second.cache.isRead(makePrivate(2, 200))).toBe(true)
      expect(second.cache.isRead(makePrivate(3, 1))).toBe(false)
    })

    it('既有使用者改版前存的一般推播已讀紀錄仍可讀回', async () => {
      // 改版前的鍵名與格式：{brand}_notification_read_status_{student}，內容為 id → true
      localStorage.setItem(
        `superbox_notification_read_status_${STUDENT_PID}`,
        LZString.compressToUTF16(JSON.stringify({ 6: true }))
      )
      const { cache } = await load()
      cache.loadReadStatus()

      expect(cache.isRead(makePush(6))).toBe(true)
      expect(cache.isRead(makePrivate(7, 6))).toBe(false)
    })

    it('不同學生帳號的私訊推播已讀狀態互不影響', async () => {
      const first = await load()
      await first.cache.markAsRead(makePrivate(2, 200))

      const second = await load()
      second.auth.user = { studentpid: 'S000000000', check: 'S000000000' } as never
      second.cache.loadReadStatus()

      expect(second.cache.isRead(makePrivate(2, 200))).toBe(false)
    })

    it('clearNotificationReadCache 會清除兩種推播的本機已讀快取', async () => {
      const { cache, clearCache } = await load()
      await cache.markAsRead(makePush(1))
      await cache.markAsRead(makePrivate(2, 200))
      expect(readCacheKeys().length).toBeGreaterThanOrEqual(2)

      clearCache()
      await flushPromises()

      expect(readCacheKeys()).toEqual([])
    })
  })
})
