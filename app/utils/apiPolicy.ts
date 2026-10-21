/**
 * API 請求政策：逾時分級、網路錯誤重試與大量請求併發上限
 */

/** API 逾時分級（毫秒） */
export const API_TIMEOUT = {
  /** 播放關鍵路徑：video-list、gen-link、播放網址 */
  critical: 8000,
  /** 背景資料：進度、字幕、大綱、筆記、收藏、公告、heartbeat、assign-site */
  background: 5000,
  /** AI 生成：/qa/askSubject、/exam/questions */
  ai: 30000,
} as const

/**
 * 大量請求的同時送出上限，避免一次湧入佔滿後端 PHP worker
 * （例如第一次登入建立課程快取時，逐科目查詢 /video-list）
 */
export const MAX_BULK_CONCURRENCY = 4

/**
 * 是否為可重試的錯誤：axios 錯誤且沒有 response（網路層錯誤或逾時）。
 * 已取消的請求（ERR_CANCELED）、有 response 的 HTTP 錯誤、非 axios 錯誤皆回傳 false。
 */
export function isRetryableNetworkError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const err = error as { isAxiosError?: boolean; response?: unknown; code?: string }
  if (err.isAxiosError !== true) return false
  if (err.code === 'ERR_CANCELED') return false
  // 沒有 response 代表網路層錯誤（斷線、DNS、逾時 ECONNABORTED / ETIMEDOUT）
  return !err.response
}

/**
 * 僅在網路錯誤/逾時時重試；HTTP 錯誤（4xx/5xx）與業務錯誤不重試。
 * @param fn 要執行的請求
 * @param retries 額外重試次數，預設 1
 */
export async function withNetworkRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  let attempt = 0
  for (;;) {
    try {
      return await fn()
    } catch (error) {
      if (attempt >= retries || !isRetryableNetworkError(error)) throw error
      attempt++
    }
  }
}
