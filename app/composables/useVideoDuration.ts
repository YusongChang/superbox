import { useBackendApi } from '~/composables/useBackendApi'
import { API_TIMEOUT, MAX_BULK_CONCURRENCY } from '~/utils/apiPolicy'
import { allSettledWithLimit } from '~/utils/concurrency'
import { parseDurationResponse, prepareDurationBatches } from '~/utils/videoDuration'

/**
 * 影片長度 API（POST /videos/duration/batch）
 *
 * 失敗（404 尚未部署、逾時、格式不符等）不重試也不丟例外，查不到的影片就不放進結果，
 * 由呼叫端改用播放器的長度。
 */
export const useVideoDuration = () => {
  const api = useBackendApi()

  /** 批量取得影片長度，回傳「影片編碼 → 秒」；只包含查得到（大於 0）的影片 */
  const fetchVideoDurations = async (videoCodes: readonly string[]): Promise<Map<string, number>> => {
    const result = new Map<string, number>()
    const batches = prepareDurationBatches(videoCodes)
    if (batches.length === 0) return result

    const settled = await allSettledWithLimit(batches, MAX_BULK_CONCURRENCY, (batch) =>
      api.post('/videos/duration/batch', { video_codes: batch }, { timeout: API_TIMEOUT.background }),
    )

    for (const outcome of settled) {
      if (outcome.status === 'rejected') {
        console.warn('[useVideoDuration] 取得影片長度失敗，改用播放器長度:', outcome.reason)
        continue
      }
      const parsed = parseDurationResponse(outcome.value?.data)
      if (!parsed) {
        console.warn('[useVideoDuration] 影片長度回應格式不符，改用播放器長度')
        continue
      }
      parsed.forEach((seconds, code) => result.set(code, seconds))
    }
    return result
  }

  return { fetchVideoDurations }
}
