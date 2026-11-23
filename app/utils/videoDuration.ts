/**
 * 影片長度工具：一律以「秒」為單位。
 *
 * 長度來源：影片長度 API（分鐘，小數第 2 位）為主，播放器 duration() 為備案。
 * 長度未知時記為 0。
 */

/** 影片長度 API 一次最多查詢的筆數 */
export const DURATION_BATCH_SIZE = 100

/** API 與播放器的長度差超過這個秒數，就視為資料庫長度有誤，改用播放器的長度 */
export const DURATION_MISMATCH_THRESHOLD_SEC = 5

/** 播放紀錄的 total_length 小於等於這個值，視為長度未知（未知時至少傳 1 給後端） */
export const UNKNOWN_TOTAL_LENGTH_MAX = 1

/** 影片長度 API 允許的影片編碼：純英數字，最長 64 字元 */
const VIDEO_CODE_PATTERN = /^[A-Za-z0-9]{1,64}$/

export const isValidVideoCode = (code: unknown): code is string =>
  typeof code === 'string' && VIDEO_CODE_PATTERN.test(code)

/** API 回傳的分鐘轉成整數秒；非有限數字或小於等於 0 一律視為未知（0） */
export const minutesToSeconds = (minutes: unknown): number => {
  const value = Number(minutes)
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.round(value * 60)
}

/** 播放器的 duration() 轉成整數秒；NaN、Infinity（直播）或小於等於 0 一律視為未知（0） */
export const playerDurationToSeconds = (duration: unknown): number => {
  const value = Number(duration)
  if (!Number.isFinite(value) || value <= 0) return 0
  return Math.floor(value)
}

/**
 * 整理要送給影片長度 API 的編碼：去重、排除格式不符的編碼（一個壞編碼會讓整批 422），
 * 再依 API 上限每 100 筆切成一批。
 */
export const prepareDurationBatches = (codes: readonly unknown[]): string[][] => {
  const unique = [...new Set(codes.filter(isValidVideoCode))]
  const batches: string[][] = []
  for (let i = 0; i < unique.length; i += DURATION_BATCH_SIZE) {
    batches.push(unique.slice(i, i + DURATION_BATCH_SIZE))
  }
  return batches
}

/**
 * 解析影片長度 API 的回應，回傳「影片編碼 → 秒」。
 * 只要 data 是陣列且元素有 video_code 與 duration_min 就採用，不檢查 success 或 error_code；
 * 長度為 0（查無資料）的項目不放進結果。格式不符回傳 null。
 */
export const parseDurationResponse = (body: unknown): Map<string, number> | null => {
  const data = (body as { data?: unknown } | null | undefined)?.data
  if (!Array.isArray(data)) return null

  const result = new Map<string, number>()
  for (const item of data) {
    const entry = item as { video_code?: unknown, duration_min?: unknown } | null
    if (!entry || typeof entry.video_code !== 'string' || !('duration_min' in entry)) return null
    const seconds = minutesToSeconds(entry.duration_min)
    if (seconds > 0) result.set(entry.video_code, seconds)
  }
  return result
}

/** API 與播放器都有長度、且相差超過門檻 */
export const isDurationMismatch = (apiSec: number | undefined, playerSec: number | undefined): boolean =>
  (apiSec ?? 0) > 0
  && (playerSec ?? 0) > 0
  && Math.abs((apiSec as number) - (playerSec as number)) > DURATION_MISMATCH_THRESHOLD_SEC

/**
 * 決定影片長度（秒）：API 為主；沒有才用播放器；兩者差距過大時以播放器（實際檔案）為準；都沒有為 0。
 */
export const resolveVideoDurationSec = (apiSec: number | undefined, playerSec: number | undefined): number => {
  const api = apiSec ?? 0
  const player = playerSec ?? 0
  if (api > 0 && player > 0) return isDurationMismatch(api, player) ? player : api
  if (api > 0) return api
  return player > 0 ? player : 0
}

/** 課堂列表每堂課的長度：未載入（undefined）留空；未知顯示 0分鐘；其餘至少 1分鐘 */
export const formatLessonMinutes = (seconds: number | undefined): string => {
  if (seconds === undefined) return ''
  if (!Number.isFinite(seconds) || seconds <= 0) return '0分鐘'
  return `${Math.max(1, Math.round(seconds / 60))}分鐘`
}

/** 總時長：秒數加總後無條件捨去到分，例如「2小時5分」「45分鐘」 */
export const formatTotalDuration = (totalSeconds: number): string => {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0
  const h = Math.floor(safe / 3600)
  const m = Math.floor((safe % 3600) / 60)
  return h > 0 ? `${h}小時${m}分` : `${m}分鐘`
}

/** 學員專區顯示影片長度（秒轉為 小時 分 秒），未知顯示 0秒 */
export const formatDuration = (totalSeconds: number): string => {
  if (!totalSeconds || totalSeconds <= 0) return '0秒'
  const h = Math.floor(totalSeconds / 3600)
  const m = Math.floor((totalSeconds % 3600) / 60)
  const s = Math.floor(totalSeconds % 60)

  let result = ''
  if (h > 0) result += `${h}小時`
  if (m > 0) result += `${m}分`
  if (s > 0 || result === '') result += `${s}秒`

  return result
}

/** 計算觀看進度百分比：>= 95% 視為 100%；長度未知（<= 1 秒）一律 0% */
export const calculateWatchProgress = (nowLength: number, totalLength: number): number => {
  if (!totalLength || totalLength <= UNKNOWN_TOTAL_LENGTH_MAX) return 0
  const progress = Math.round((nowLength / totalLength) * 100)
  return progress >= 95 ? 100 : Math.max(0, Math.min(progress, 100))
}

/** 課程頁進度的分母：影片長度優先；沒有才用播放紀錄的 total_length（需大於 1 秒）；都沒有為 0 */
export const progressDenominatorSec = (durationSec: number | undefined, recordTotalLength: number | undefined): number => {
  if ((durationSec ?? 0) > 0) return durationSec as number
  const record = recordTotalLength ?? 0
  return record > UNKNOWN_TOTAL_LENGTH_MAX ? record : 0
}

/** 儲存播放紀錄時送給後端的 total_length：長度未知時至少送 1 */
export const totalLengthForSave = (durationSec: number | undefined): number =>
  Math.max(UNKNOWN_TOTAL_LENGTH_MAX, durationSec ?? 0)
