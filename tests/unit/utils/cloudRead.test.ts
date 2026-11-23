import { describe, it, expect, vi, beforeEach } from 'vitest'
import axios from 'axios'
import {
  READ_API_BASE,
  READ_BATCH_CONCURRENCY,
  fetchCloudReads,
  postCloudRead,
  runWithConcurrency,
} from '~/utils/cloudRead'

vi.mock('axios')

describe('cloudRead 工具與型別規範測試', () => {
  const mockGet = vi.fn()
  const mockPost = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(axios.create).mockReturnValue({
      get: mockGet,
      post: mockPost,
    } as unknown as ReturnType<typeof axios.create>)
  })

  it('常數定義符合規範', () => {
    expect(READ_API_BASE).toBe('https://cf_note_read.jurui2008.workers.dev')
    expect(READ_BATCH_CONCURRENCY).toBe(5)
  })

  describe('fetchCloudReads', () => {
    it('無 token 時直接回傳 null，不發送請求', async () => {
      const result = await fetchCloudReads(null)
      expect(result).toBeNull()
      expect(mockGet).not.toHaveBeenCalled()
    })

    it('請求成功時回傳標準 CloudReadsResponse 型別物件', async () => {
      mockGet.mockResolvedValueOnce({
        data: {
          announcement: ['101', '102'],
          push: ['1', '2'],
          private_push: ['123', '124'],
        },
      })

      const result = await fetchCloudReads('test-token')
      expect(result).toEqual({
        announcement: ['101', '102'],
        push: ['1', '2'],
        private_push: ['123', '124'],
      })
      expect(mockGet).toHaveBeenCalledWith('/reads')
    })

    it('回應缺漏欄位時提供預設空陣列', async () => {
      mockGet.mockResolvedValueOnce({ data: {} })

      const result = await fetchCloudReads('test-token')
      expect(result).toEqual({
        announcement: [],
        push: [],
        private_push: [],
      })
    })

    it('請求失敗時靜默捕捉並回傳 null，不拋出錯誤', async () => {
      mockGet.mockRejectedValueOnce(new Error('Network error'))

      const result = await fetchCloudReads('test-token')
      expect(result).toBeNull()
    })

    it('併發呼叫時合併為單一請求（Inflight Deduping）', async () => {
      let resolvePromise: (value: unknown) => void = () => {}
      const pendingPromise = new Promise((resolve) => {
        resolvePromise = resolve
      })

      mockGet.mockReturnValueOnce(pendingPromise)

      const promise1 = fetchCloudReads('dedup-token')
      const promise2 = fetchCloudReads('dedup-token')

      expect(mockGet).toHaveBeenCalledTimes(1)

      resolvePromise({
        data: {
          announcement: ['99'],
          push: ['88'],
        },
      })

      const [res1, res2] = await Promise.all([promise1, promise2])
      expect(res1).toEqual({ announcement: ['99'], push: ['88'], private_push: [] })
      expect(res2).toEqual({ announcement: ['99'], push: ['88'], private_push: [] })
    })
  })

  describe('postCloudRead', () => {
    it('無 token 時回傳 false', async () => {
      const result = await postCloudRead(null, 'announcement', 101)
      expect(result).toBe(false)
      expect(mockPost).not.toHaveBeenCalled()
    })

    it('成功送出時將 id 轉為字串並回傳 true', async () => {
      mockPost.mockResolvedValueOnce({ data: { success: true } })

      const result = await postCloudRead('valid-token', 'announcement', 101)
      expect(result).toBe(true)
      expect(mockPost).toHaveBeenCalledWith('/reads', {
        type: 'announcement',
        id: '101',
      })
    })

    it('私訊推播以 type=private_push 送出，id 轉為字串', async () => {
      mockPost.mockResolvedValueOnce({ data: { success: true } })

      const result = await postCloudRead('valid-token', 'private_push', 123)
      expect(result).toBe(true)
      expect(mockPost).toHaveBeenCalledWith('/reads', {
        type: 'private_push',
        id: '123',
      })
    })

    it('遇到 retryable: false（如 DB_QUOTA_EXCEEDED）時不進行重試直接回傳 false', async () => {
      const quotaError = {
        response: {
          status: 503,
          data: {
            message: '已讀服務使用額度已達上限',
            code: 'DB_QUOTA_EXCEEDED',
            retryable: false,
          },
        },
      }
      mockPost.mockRejectedValueOnce(quotaError)

      const result = await postCloudRead('valid-token', 'push', 5)
      expect(result).toBe(false)
      expect(mockPost).toHaveBeenCalledTimes(1)
    })
  })

  describe('runWithConcurrency', () => {
    it('依照限流設定執行併發任務', async () => {
      const items = [1, 2, 3, 4, 5, 6, 7]
      let activeCount = 0
      let maxActiveCount = 0

      const executedItems: number[] = []

      await runWithConcurrency(items, 3, async (item) => {
        activeCount++
        maxActiveCount = Math.max(maxActiveCount, activeCount)
        await new Promise((r) => setTimeout(r, 20))
        executedItems.push(item)
        activeCount--
      })

      expect(maxActiveCount).toBeLessThanOrEqual(3)
      expect(executedItems).toHaveLength(7)
    })

    it('空陣列時正常結束不報錯', async () => {
      const worker = vi.fn()
      await runWithConcurrency([], 5, worker)
      expect(worker).not.toHaveBeenCalled()
    })
  })
})

