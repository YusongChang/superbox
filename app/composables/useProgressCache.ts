import { useBackendApi } from '~/composables/useBackendApi'
import { API_TIMEOUT } from '~/utils/apiPolicy'
import type { ProgressRecord } from '~/types'

// 模組層級狀態（單例共享）
const isProgressSyncing = ref(false)
const progressData = ref<ProgressRecord[]>([])
let syncPromise: Promise<void> | null = null
/** 播放紀錄新鮮期：5 分鐘內不重複下載（本地儲存的進度已由 updateVideoProgress 即時寫入） */
const PROGRESS_FRESH_MS = 5 * 60 * 1000
/** 上次成功取得播放紀錄的時間戳；失敗不更新 */
let lastFetchedAt = 0

/**
 * 播放紀錄記憶體同步 Composable
 * - 透過 syncPromise 單例確保全站共用同一個 Fetch 過程
 * - 進入學員專區各頁（useStudentAreaSync）時統一觸發同步
 */
export const useProgressCache = () => {
  const api = useBackendApi()

  /**
   * 檢查並同步播放紀錄
   * @param force 是否忽略新鮮期強制重新抓取
   */
  const checkAndRefreshCache = async (force = false): Promise<void> => {
    //只在瀏覽器端執行，SSR 伺服器端直接中斷！
    if (!import.meta.client) return

    // 5 分鐘內已成功取得過，直接使用記憶體資料
    if (!force && lastFetchedAt > 0 && Date.now() - lastFetchedAt < PROGRESS_FRESH_MS) {
      return
    }

    // 如果已有正在進行中的同步 Promise，直接共用
    if (syncPromise) {
      return syncPromise
    }

    // 建立新的同步 Promise（單例）
    syncPromise = fetchProgress()

    try {
      await syncPromise
    } finally {
      // 同步完成後清除 Promise，下次進入可重新抓取
      syncPromise = null
    }
  }

  /**
   * 從 API 抓取所有播放紀錄
   * 固定 per_page: 3000，不設時間範圍
   */
  const fetchProgress = async (): Promise<void> => {
    isProgressSyncing.value = true
    try {
      const response = await api.post(
        '/play-record/list',
        { per_page: 3000 },
        { timeout: API_TIMEOUT.background },
      )

      if (response.data?.error_code === 0 && Array.isArray(response.data.data)) {
        progressData.value = response.data.data
        lastFetchedAt = Date.now()
      } else {
        // 失敗時保留既有資料，避免蓋掉本地剛儲存的進度
        console.error('[useProgressCache] 取得播放紀錄失敗:', response.data?.message)
      }
    } catch (error) {
      // 失敗時保留既有資料，避免蓋掉本地剛儲存的進度
      console.error('[useProgressCache] 取得播放紀錄失敗:', error)
    } finally {
      isProgressSyncing.value = false
    }
  }

  /**
   * 取得單一影片的播放進度
   * @param courseSeq 選課序
   * @param videoName 影片編碼
   * @returns 進度紀錄或 null
   */
  const getVideoProgress = (courseSeq: number | string, videoName: string): ProgressRecord | null => {
    const seq = Number(courseSeq)
    return progressData.value.find(
      (item: ProgressRecord) => item.course_seq === seq && item.video_name === videoName
    ) || null
  }

  /**
   * 取得單一影片的課程名稱
   * @param courseSeq 選課序
   * @param videoName 影片編碼
   * @returns 課程名稱或 null
   */
  const getCourseName = (courseSeq: number | string, videoName: string): string | null => {
    const record = getVideoProgress(courseSeq, videoName)
    return record?.course_name || null
  }

  /**
   * 手動更新快取，通常於儲存播放進度後呼叫
   * @param courseSeq 選課序
   * @param videoName 影片編碼
   * @param totalLength 總長度(秒)
   * @param nowLength 當前長度(秒)
   */
  const updateVideoProgress = (courseSeq: number | string, videoName: string, totalLength: number, nowLength: number) => {
    const seq = Number(courseSeq)
    const existingIndex = progressData.value.findIndex(
      (item: ProgressRecord) => item.course_seq === seq && item.video_name === videoName
    )
    if (existingIndex !== -1 && progressData.value[existingIndex]) {
      progressData.value[existingIndex].total_length = totalLength
      progressData.value[existingIndex].now_length = nowLength
      // 為了觸發響應式更新，可以直接賦值或者更替陣列元素
      progressData.value = [...progressData.value]
    } else {
      progressData.value.push({
        course_seq: seq,
        video_name: videoName,
        total_length: totalLength,
        now_length: nowLength
      })
    }
  }

  return {
    isProgressSyncing,
    progressData,
    checkAndRefreshCache,
    getVideoProgress,
    getCourseName,
    updateVideoProgress
  }
}
