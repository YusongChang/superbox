import { useBackendApi } from '~/composables/useBackendApi'
import { useAuthStore } from '~/stores/auth'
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

/** sessionStorage 鍵名前綴：重新整理頁面後先以上次的資料顯示，背景再更新 */
const STORAGE_KEY_PREFIX = 'progress_cache'
/** 已從 sessionStorage 還原過的鍵名（同一帳號只還原一次） */
let hydratedKey: string | null = null
/** 本地即時更新過的進度（key → 更新時間），避免較早送出的伺服器回應蓋掉較新的本地進度 */
const localUpdatedAt = new Map<string, number>()

const recordKey = (courseSeq: number, videoName: string) => `${courseSeq}|${videoName}`

// 獨立的清除函式，不依賴 Vue/Nuxt context（登出時由 auth store 呼叫）
// 清空記憶體資料並移除所有帳號的 sessionStorage 暫存
export const clearProgressCache = () => {
  progressData.value = []
  lastFetchedAt = 0
  hydratedKey = null
  localUpdatedAt.clear()

  if (import.meta.client) {
    try {
      const keysToRemove: string[] = []
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i)
        if (key && key.includes(STORAGE_KEY_PREFIX)) keysToRemove.push(key)
      }
      keysToRemove.forEach(key => sessionStorage.removeItem(key))
    } catch {
      // sessionStorage 不可用（隱私模式等）時忽略，記憶體資料已清空
    }
  }
}

/**
 * 播放紀錄記憶體同步 Composable
 * - 透過 syncPromise 單例確保全站共用同一個 Fetch 過程
 * - 進入 student-area.vue 時由父層統一觸發同步
 * - 資料同步存入 sessionStorage：同一個瀏覽器分頁重新整理時，先以暫存資料顯示，
 *   背景請求完成後（響應式）自動更新為最新進度
 */
export const useProgressCache = () => {
  const api = useBackendApi()
  const authStore = useAuthStore()

  // 帶品牌與帳號的鍵名；尚未登入（無帳號）時回傳 null，不讀寫暫存
  const getStorageKey = (): string | null => {
    const studentCheck = authStore.user?.check || authStore.user?.studentpid
    if (!studentCheck) return null
    return `${authStore.website || 'superbox'}_${STORAGE_KEY_PREFIX}_${studentCheck}`
  }

  const persistToSession = () => {
    const key = getStorageKey()
    if (!key) return
    try {
      sessionStorage.setItem(key, JSON.stringify(progressData.value))
    } catch {
      // 容量不足或 sessionStorage 不可用時略過，不影響功能
    }
  }

  /** 記憶體尚無資料時，從 sessionStorage 還原上次的播放紀錄（不更新 lastFetchedAt，仍會重新抓取） */
  const hydrateFromSession = () => {
    const key = getStorageKey()
    if (!key || hydratedKey === key) return
    hydratedKey = key
    if (progressData.value.length > 0) return

    try {
      const raw = sessionStorage.getItem(key)
      if (!raw) return
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        progressData.value = parsed
      } else {
        sessionStorage.removeItem(key)
      }
    } catch {
      // 資料損毀：移除，等待重新抓取
      try { sessionStorage.removeItem(key) } catch { /* ignore */ }
    }
  }

  /**
   * 檢查並同步播放紀錄
   * @param force 是否忽略新鮮期強制重新抓取
   */
  const checkAndRefreshCache = async (force = false): Promise<void> => {
    //只在瀏覽器端執行，SSR 伺服器端直接中斷！
    if (!import.meta.client) return

    hydrateFromSession()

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
    // 請求發出時的登入狀態與時間；回應抵達時據此判斷是否仍有效、哪些本地進度比回應新
    const syncToken = authStore.token
    const startedAt = Date.now()
    try {
      const response = await api.post(
        '/play-record/list',
        { per_page: 3000 },
        { timeout: API_TIMEOUT.background },
      )

      // 請求期間登入狀態已變更（如登出）：捨棄回應，避免舊帳號的資料寫回
      if (authStore.token !== syncToken) return

      if (response.data?.error_code === 0 && Array.isArray(response.data.data)) {
        progressData.value = mergeLocalUpdates(response.data.data as ProgressRecord[], startedAt)
        lastFetchedAt = Date.now()
        persistToSession()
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
   * 將伺服器回應與本地即時更新合併
   * 請求發出時（含）之後才在本地更新的進度，比回應新，保留本地值；其餘以伺服器為準
   */
  const mergeLocalUpdates = (incoming: ProgressRecord[], startedAt: number): ProgressRecord[] => {
    const newerLocal = new Map<string, ProgressRecord>()
    for (const record of progressData.value) {
      const key = recordKey(record.course_seq, record.video_name)
      const updatedAt = localUpdatedAt.get(key)
      if (updatedAt !== undefined && updatedAt >= startedAt) newerLocal.set(key, record)
    }
    // 早於請求發出時間的本地更新，伺服器回應已包含，不需再追蹤
    for (const [key, updatedAt] of localUpdatedAt) {
      if (updatedAt < startedAt) localUpdatedAt.delete(key)
    }
    if (newerLocal.size === 0) return incoming

    const merged = incoming.map((record) => newerLocal.get(recordKey(record.course_seq, record.video_name)) ?? record)
    const incomingKeys = new Set(incoming.map((r) => recordKey(r.course_seq, r.video_name)))
    for (const [key, record] of newerLocal) {
      if (!incomingKeys.has(key)) merged.push(record) // 回應尚未包含的新紀錄
    }
    return merged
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
    localUpdatedAt.set(recordKey(seq, videoName), Date.now())
    persistToSession()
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
