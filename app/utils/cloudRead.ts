import axios from 'axios'
import { API_TIMEOUT, isRetryableNetworkError } from '~/utils/apiPolicy'

/** 雲端已讀服務（cf_note_read）網址 */
export const READ_API_BASE = 'https://cf_note_read.jurui2008.workers.dev'

export type CloudReadType = 'announcement' | 'push' | 'private_push'

export interface CloudReadsResponse {
  announcement: string[]
  push: string[]
  private_push: string[]
}

/** 可重試錯誤（網路錯誤、retryable: true、無 body 的閘道錯誤）的最大重試次數 */
const MAX_RETRIES = 2
const RETRY_DELAY_MS = 600
/**
 * 批次標記已讀時最多同時送出的請求數
 * 已讀服務跑在 Cloudflare Worker，與主後端的 MAX_BULK_CONCURRENCY（PHP worker）分開設定
 */
export const READ_BATCH_CONCURRENCY = 5

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * 已讀服務使用獨立的 axios 實例：
 * 不掛載主後端的 401 攔截器，避免第三方 Worker 的驗證異常觸發全域「登入過期」彈窗。
 * 已讀同步不阻擋使用者操作，屬於背景資料逾時分級。
 */
const createReadClient = (token: string) =>
  axios.create({
    baseURL: READ_API_BASE,
    timeout: API_TIMEOUT.background,
    headers: { Authorization: `Bearer ${token}` },
  })

interface ReadApiError {
  response?: { status?: number; data?: { message?: string; retryable?: boolean; request_id?: string } }
}

/** 失敗時僅輸出至 console（含 request_id），不打擾使用者 */
const logReadError = (action: string, error: unknown) => {
  const data = (error as ReadApiError)?.response?.data
  console.error(`[cloudRead] ${action}失敗:`, data?.message ?? error, data?.request_id ?? '')
}

/**
 * 是否可重試：
 * 1. 網路層錯誤（斷線、逾時）沿用專案共用判斷
 * 2. API 有明確回傳 retryable 時完全依其值（例如 503 DB_QUOTA_EXCEEDED 為 false，不可重試）
 * 3. 沒有 body 的閘道錯誤（Cloudflare 自身回應的 502/503/504）
 */
const isRetryable = (error: unknown): boolean => {
  if (isRetryableNetworkError(error)) return true

  const err = error as ReadApiError
  const retryable = err?.response?.data?.retryable
  if (typeof retryable === 'boolean') return retryable

  const status = err?.response?.status
  return status === 502 || status === 503 || status === 504
}

/** 共用重試：只重試可重試的錯誤，最多 MAX_RETRIES 次，間隔遞增 */
const withReadRetry = async <T>(fn: () => Promise<T>): Promise<T> => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn()
    } catch (error) {
      if (attempt >= MAX_RETRIES || !isRetryable(error)) throw error
      await sleep(RETRY_DELAY_MS * (attempt + 1))
    }
  }
}

/**
 * 進行中的 GET 請求（依 token 區分）
 * 公告與通知快取幾乎同時呼叫時共用同一個請求；API 一次回傳兩種已讀，不需各打一次。
 */
let inflightReads: { token: string; promise: Promise<CloudReadsResponse | null> } | null = null

const requestCloudReads = async (token: string): Promise<CloudReadsResponse | null> => {
  try {
    const response = await withReadRetry(() =>
      createReadClient(token).get<Partial<CloudReadsResponse>>('/reads'),
    )
    return {
      announcement: response.data?.announcement ?? [],
      push: response.data?.push ?? [],
      private_push: response.data?.private_push ?? [],
    }
  } catch (error) {
    logReadError('讀取已讀紀錄', error)
    return null
  }
}

/** 取得目前學生全部已讀 ID；失敗回傳 null（呼叫端不可視為全部未讀） */
export const fetchCloudReads = (token: string | null): Promise<CloudReadsResponse | null> => {
  if (!token) return Promise.resolve(null)
  if (inflightReads?.token === token) return inflightReads.promise

  const promise = requestCloudReads(token).finally(() => {
    if (inflightReads?.promise === promise) inflightReads = null
  })
  inflightReads = { token, promise }
  return promise
}

/**
 * 記錄單筆已讀；可重試錯誤自動重試，最終成功回傳 true
 * API 對重複標記具冪等性，逾時後重送不會產生重複資料
 */
export const postCloudRead = async (
  token: string | null,
  type: CloudReadType,
  id: number | string,
): Promise<boolean> => {
  if (!token) return false
  try {
    await withReadRetry(() => createReadClient(token).post('/reads', { type, id: String(id) }))
    return true
  } catch (error) {
    logReadError('記錄已讀', error)
    return false
  }
}

/** 限制併發數執行多個任務，各任務獨立，不會因單筆失敗中斷 */
export const runWithConcurrency = async <T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> => {
  let cursor = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++] as T
      await worker(item)
    }
  })
  await Promise.all(runners)
}

