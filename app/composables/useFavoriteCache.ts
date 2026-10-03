import { ref, type Ref } from 'vue'
import LZString from 'lz-string'
import { useAuthStore } from '~/stores/auth'
import { useBackendApi } from '~/composables/useBackendApi'
import { API_TIMEOUT } from '~/utils/apiPolicy'
import type { CachedFavoriteItem, FavoriteListResponse } from '~/types'

const isSyncing: Ref<boolean> = ref(false)

const FAVORITE_CACHE_KEY_PREFIX = 'favorite_cache'

// 獨立的清除函式，不依賴 Vue/Nuxt context
// 遍歷 localStorage 清除所有匹配前綴的項目（處理登出時無法取得帳號的情況）
export const clearFavoriteCache = () => {
  if (import.meta.client) {
    const keysToRemove: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.includes(FAVORITE_CACHE_KEY_PREFIX)) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach(key => localStorage.removeItem(key))
  }
}

// 清除快取；localStorage 本身拋錯時只記錄，不讓呼叫端因此 reject
const safeClearFavoriteCache = () => {
  try {
    clearFavoriteCache()
  } catch (e) {
    console.error('[useFavoriteCache] 清除收藏快取失敗:', e)
  }
}

let favoriteSyncPromise: Promise<void> | null = null

// 最新一次「發出」的收藏清單請求編號（所有 useFavoriteCache 實例共用）
// 只有最新發出的請求可以寫入或清除快取，避免較舊的回應晚到而覆蓋或清除較新的結果
let latestFavoriteRequestId = 0

// written：已寫入快取；failed：error_code 非 0（未寫入）；superseded：已有更新的請求，本次回應被捨棄
type FavoriteFetchResult = 'written' | 'failed' | 'superseded'

export interface UseFavoriteCacheReturn {
  isSyncing: Ref<boolean>
  checkAndRefreshCache: () => Promise<void>
  forceRefresh: (isSilent?: boolean) => Promise<boolean>
  getAllFavorites: () => CachedFavoriteItem[]
  getFavoriteVideoNames: (subjectString: string, courseSeq: number) => string[]
  clearCache: () => void
}

export const useFavoriteCache = (): UseFavoriteCacheReturn => {
  const authStore = useAuthStore()
  const api = useBackendApi()

  // 動態產生帶帳號前綴的快取鍵名
  const getCacheKey = () => {
    const brand = authStore.website || 'superbox'
    const studentCheck = authStore.user?.check || authStore.user?.studentpid
    return `${brand}_${FAVORITE_CACHE_KEY_PREFIX}_${studentCheck}`
  }

  /**
   * 檢查並同步收藏快取
   * 若 localStorage 中尚無快取，則呼叫 API 取得並存入
   */
  const checkAndRefreshCache = async (): Promise<void> => {
    if (!import.meta.client) return

    const token = authStore.token
    if (!token) return

    const existingStr = localStorage.getItem(getCacheKey())
    if (existingStr) {
      // 已經有快取，直接返回
      return
    }

    // 若已有同步中的 Promise，共用該 Promise
    if (favoriteSyncPromise) {
      return favoriteSyncPromise
    }

    favoriteSyncPromise = (async () => {
      isSyncing.value = true
      try {
        // 發出請求前才取得編號，之後若有更新的請求，本次回應不會寫入快取
        await fetchFavoriteList(++latestFavoriteRequestId)
      } finally {
        isSyncing.value = false
        favoriteSyncPromise = null
      }
    })()

    return favoriteSyncPromise
  }

  /**
   * 呼叫收藏列表 API 並存入 localStorage
   * @param requestId 本次請求的編號（呼叫端在發出請求前自 latestFavoriteRequestId 取得）
   * @returns 'written' 已寫入快取；'failed' error_code 非 0（未寫入）；
   *          'superseded' 回應抵達時已有更新的請求，本次不寫入。網路錯誤仍會 throw
   */
  const fetchFavoriteList = async (requestId: number): Promise<FavoriteFetchResult> => {
    const response = await api.post<FavoriteListResponse>('/favorite-list/list', {
      per_page: 1000
    }, { timeout: API_TIMEOUT.background })

    // 已有更新的請求：捨棄本次回應（不論成功或失敗），不寫入也不記錄
    if (requestId !== latestFavoriteRequestId) return 'superseded'

    const data = response.data
    if (data.error_code !== 0) {
      console.error('[useFavoriteCache] 取得收藏清單失敗:', data.message)
      return 'failed'
    }

    const favoriteItems: CachedFavoriteItem[] = data.data || []

    // 壓縮並存入 localStorage
    const jsonStr = JSON.stringify(favoriteItems)
    const compressed = LZString.compressToUTF16(jsonStr)
    localStorage.setItem(getCacheKey(), compressed)
    return 'written'
  }

  /**
   * 強制重新同步收藏快取
   * 請求期間保留舊快取，成功後才覆寫；失敗時清除快取（下次 checkAndRefreshCache 會重新同步）。
   * 只有最新發出的請求能寫入或清除快取；被更新請求取代者不動快取並回傳 false。
   * 此函式永不 reject（含 localStorage 寫入/清除拋錯）：呼叫端應以回傳值判斷同步是否成功，
   * 不可將同步失敗視為異動失敗。
   * @param isSilent 是否為靜默模式（不觸發全域 Loading 遮罩）
   * @returns 同步成功回傳 true，失敗、被取代（或在伺服端執行）回傳 false
   */
  const forceRefresh = async (isSilent: boolean = false): Promise<boolean> => {
    if (!import.meta.client) return false
    if (!isSilent) isSyncing.value = true
    // 發出請求前才取得編號，之後若有更新的請求，本次回應不會寫入或清除快取
    const requestId = ++latestFavoriteRequestId
    try {
      const result = await fetchFavoriteList(requestId)
      if (result === 'failed') safeClearFavoriteCache()
      return result === 'written'
    } catch (e) {
      // 被取代的請求（含寫入前即失敗者）不記錄、不清除，避免清掉較新請求已寫入的快取
      if (requestId === latestFavoriteRequestId) {
        console.error('[useFavoriteCache] 強制同步收藏清單失敗:', e)
        safeClearFavoriteCache()
      }
      return false
    } finally {
      if (!isSilent) isSyncing.value = false
    }
  }

  /**
   * 取得所有已快取的收藏項目
   */
  const getAllFavorites = (): CachedFavoriteItem[] => {
    if (!import.meta.client) return []
    const compressed = localStorage.getItem(getCacheKey())
    if (!compressed) return []

    try {
      const decompressed = LZString.decompressFromUTF16(compressed)
      if (!decompressed) return []
      return JSON.parse(decompressed) as CachedFavoriteItem[]
    } catch (e) {
      console.error('[useFavoriteCache] 讀取快取時發生錯誤:', e)
      return []
    }
  }

  /**
   * 取得特定科目和選課序下已收藏的影片編碼清單
   * @param subjectString 科目編碼
   * @param courseSeq 選課序
   */
  const getFavoriteVideoNames = (subjectString: string, courseSeq: number): string[] => {
    const allFavorites = getAllFavorites()
    return allFavorites
      .filter(item => item.subject_string === subjectString && item.course_seq === courseSeq)
      .map(item => item.video_name)
  }

  return {
    isSyncing,
    checkAndRefreshCache,
    forceRefresh,
    getAllFavorites,
    getFavoriteVideoNames,
    clearCache: clearFavoriteCache
  }
}