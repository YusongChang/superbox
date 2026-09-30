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

let favoriteSyncPromise: Promise<void> | null = null

export interface UseFavoriteCacheReturn {
  isSyncing: Ref<boolean>
  checkAndRefreshCache: () => Promise<void>
  forceRefresh: () => Promise<void>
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
        await fetchFavoriteList()
      } finally {
        isSyncing.value = false
        favoriteSyncPromise = null
      }
    })()

    return favoriteSyncPromise
  }

  /**
   * 呼叫收藏列表 API 並存入 localStorage
   */
  const fetchFavoriteList = async () => {
    const response = await api.post<FavoriteListResponse>('/favorite-list/list', {
      per_page: 1000
    }, { timeout: API_TIMEOUT.background })

    const data = response.data
    if (data.error_code !== 0) {
      console.error('[useFavoriteCache] 取得收藏清單失敗:', data.message)
      return
    }

    const favoriteItems: CachedFavoriteItem[] = data.data || []

    // 壓縮並存入 localStorage
    const jsonStr = JSON.stringify(favoriteItems)
    const compressed = LZString.compressToUTF16(jsonStr)
    localStorage.setItem(getCacheKey(), compressed)
  }

  /**
   * 強制重新同步收藏快取（清除後重新取得）
   * @param isSilent 是否為靜默模式（不觸發全域 Loading 遮罩）
   */
  const forceRefresh = async (isSilent: boolean = false) => {
    if (!import.meta.client) return
    clearFavoriteCache()
    try {
      if (!isSilent) isSyncing.value = true
      await fetchFavoriteList()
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