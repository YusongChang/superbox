import { useBackendApi } from '~/composables/useBackendApi'
import type { ApiPlayRecordInfoResponse, ApiPlayRecordInfoData } from '~/types'

/**
 * 播放紀錄快取介面
 * 對應 API /play-record/list 回傳的 data 陣列元素
 */
export interface ProgressRecord {
  course_seq: number
  video_name: string
  course_name?: string
  total_length: number // 影片總長度（秒）
  now_length: number   // 已觀看長度（秒）
}

// 模組層級狀態（單例共享）
const isProgressSyncing = ref(false)
const progressData = ref<ProgressRecord[]>([])
let syncPromise: Promise<void> | null = null

/**
 * 播放紀錄記憶體同步 Composable
 * - 透過 syncPromise 單例確保全站共用同一個 Fetch 過程
 * - 進入 student-area.vue 時由父層統一觸發同步
 */
export const useProgressCache = () => {
  const api = useBackendApi()

  /**
   * 檢查並同步播放紀錄
   * 進入學生專區時觸發，強制抓取最新資料
   */
  const checkAndRefreshCache = async (): Promise<void> => {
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
      const response = await api.post('/play-record/list', {
        per_page: 3000
      })

      if (response.data?.error_code === 0 && Array.isArray(response.data.data)) {
        progressData.value = response.data.data
      } else {
        progressData.value = []
        console.error('[useProgressCache] 取得播放紀錄失敗:', response.data?.message)
      }
    } catch (error) {
      progressData.value = []
      console.error('[useProgressCache] 取得播放紀錄失敗:', error)
    } finally {
      isProgressSyncing.value = false
    }
  }

  /**
   * 取得單一影片播放紀錄 (/backend/api/play-record/info)
   * @param subjectstring 科目編碼
   * @param videoName 影片編碼
   */
  const fetchSingleVideoProgress = async (
    subject_string: string,
    videoName: string
  ): Promise<ApiPlayRecordInfoData | null> => {
    try {
      const response = await api.post<ApiPlayRecordInfoResponse>('/play-record/info', {
        subject_string,
        video_name: videoName
      })

      if (response.data?.error_code === 0 && response.data?.data) {
        return response.data.data
      }
      return null
    } catch (error) {
      console.error(`[useProgressCache] 取得單一影片播放紀錄失敗 (${videoName}):`, error)
      return null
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
    fetchSingleVideoProgress,
    getVideoProgress,
    getCourseName,
    updateVideoProgress
  }
}