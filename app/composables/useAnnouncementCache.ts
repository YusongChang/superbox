import LZString from 'lz-string'
import { useAuthStore } from '~/stores/auth'
import { useBackendApi } from '~/composables/useBackendApi'
import type { AnnouncementItem, AnnouncementListResponse } from '~/types'
import {
  fetchCloudReads,
  postCloudRead,
  runWithConcurrency,
  READ_BATCH_CONCURRENCY,
} from '~/utils/cloudRead'

// === 模組層級狀態（單例共享） ===
/** 公告列表快取（僅用於 Navbar 紅點判斷，取第一頁即可） */
const announcements = ref<AnnouncementItem[]>([])
const isSyncing = ref(false)
/** 已讀狀態對照表 (id → true) */
const readStatusMap = ref<Record<number, boolean>>({})

const ANNOUNCEMENT_READ_KEY_PREFIX = 'announcement_read_status'

/** 背景初始化單例 Promise，防止重複觸發 */
let initPromise: Promise<void> | null = null

/**
 * 獨立的清除函式，不依賴 Vue/Nuxt context
 * 遍歷 localStorage 清除所有匹配前綴的項目（處理登出時無法取得帳號的情況）
 */
export const clearAnnouncementReadCache = () => {
  if (import.meta.client) {
    const keysToRemove: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.includes(ANNOUNCEMENT_READ_KEY_PREFIX)) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach(key => localStorage.removeItem(key))
  }
}

export const useAnnouncementCache = () => {
  const authStore = useAuthStore()
  const api = useBackendApi()

  // 動態產生帶帳號前綴的快取鍵名
  const getCacheKey = () => {
    const brand = authStore.website || 'superbox'
    const studentCheck = authStore.user?.check || authStore.user?.studentpid
    return `${brand}_${ANNOUNCEMENT_READ_KEY_PREFIX}_${studentCheck}`
  }

  /**
   * 從 localStorage 載入已讀狀態（lz-string 解壓縮）
   */
  const loadReadStatus = () => {
    if (!import.meta.client) return
    const compressed = localStorage.getItem(getCacheKey())
    if (!compressed) {
      readStatusMap.value = {}
      return
    }
    try {
      const decompressed = LZString.decompressFromUTF16(compressed)
      if (!decompressed) {
        readStatusMap.value = {}
        return
      }
      readStatusMap.value = JSON.parse(decompressed) as Record<number, boolean>
    } catch (e) {
      console.error('[useAnnouncementCache] 讀取已讀快取時發生錯誤:', e)
      readStatusMap.value = {}
    }
  }

  /**
   * 將已讀狀態寫入 localStorage（lz-string 壓縮）
   */
  const saveReadStatus = () => {
    if (!import.meta.client) return
    const jsonStr = JSON.stringify(readStatusMap.value)
    const compressed = LZString.compressToUTF16(jsonStr)
    localStorage.setItem(getCacheKey(), compressed)
  }

  /**
   * 從雲端取得已讀 ID 並與本機合併（聯集）
   * 讀取失敗時保留本機狀態，不視為全部未讀
   */
  const syncCloudReads = async (): Promise<void> => {
    const reads = await fetchCloudReads(authStore.token)
    if (!reads) return
    let changed = false
    reads.announcement.forEach((rawId) => {
      const id = Number(rawId)
      if (!isNaN(id) && !readStatusMap.value[id]) {
        readStatusMap.value[id] = true
        changed = true
      }
    })
    if (changed) saveReadStatus()
  }

  /**
   * 標記指定公告為已讀（樂觀更新）
   * 先更新畫面與本機快取，再非同步寫入雲端；最終寫入失敗則回滾
   * @param id 公告 ID
   */
  const markAsRead = async (id: number): Promise<void> => {
    if (readStatusMap.value[id]) return // 已經是已讀，不重複操作
    readStatusMap.value[id] = true
    saveReadStatus()
    const ok = await postCloudRead(authStore.token, 'announcement', id)
    if (!ok) {
      readStatusMap.value[id] = false
      saveReadStatus()
    }
  }

  /** 批次標記已讀：限制併發數，各筆獨立重試與回滾 */
  const markMultipleAsRead = async (ids: number[]): Promise<void> => {
    const unreadIds = ids.filter((id) => !readStatusMap.value[id])
    await runWithConcurrency(unreadIds, READ_BATCH_CONCURRENCY, markAsRead)
  }

  /**
   * 判斷指定公告是否已讀
   * @param id 公告 ID
   */
  const isRead = (id: number): boolean => {
    return !!readStatusMap.value[id]
  }

  /**
   * 取得公告列表（僅供 Navbar 紅點判斷，取所有公告的第一頁）
   * 包含置頂與非置頂，只需判斷是否有未讀即可
   */
  const fetchAnnouncementsForBadge = async (): Promise<void> => {
    isSyncing.value = true
    try {
      // 取得置頂公告
      const pinnedResponse = await api.post<AnnouncementListResponse>('/announcements/list', {
        isTop: 1,
        per_page: 100
      })
      // 取得一般公告（第一頁）
      const generalResponse = await api.post<AnnouncementListResponse>('/announcements/list', {
        isTop: 0,
        page: 1,
        per_page: 100
      })

      const pinnedList = pinnedResponse.data.success ? pinnedResponse.data.data.list : []
      const generalList = generalResponse.data.success ? generalResponse.data.data.list : []

      announcements.value = [...pinnedList, ...generalList]
    } catch (error) {
      announcements.value = []
      console.error('[useAnnouncementCache] 取得公告列表失敗:', error)
    } finally {
      isSyncing.value = false
    }
  }

  /**
   * 背景初始化：載入已讀狀態 + 取得公告列表（單例 Promise 防止重複請求）
   * 供 Navbar 掛載時呼叫
   */
  const backgroundInit = async (): Promise<void> => {
    if (initPromise) return initPromise

    initPromise = (async () => {
      loadReadStatus()
      await Promise.all([fetchAnnouncementsForBadge(), syncCloudReads()])
    })()

    return initPromise
  }

  /** 是否有任何未讀公告 */
  const hasAnyUnread = computed(() => {
    return announcements.value.some((a: AnnouncementItem) => !readStatusMap.value[a.id])
  })

  return {
    announcements,
    isSyncing,
    readStatusMap,
    hasAnyUnread,
    loadReadStatus,
    saveReadStatus,
    syncCloudReads,
    markAsRead,
    markMultipleAsRead,
    isRead,
    fetchAnnouncementsForBadge,
    backgroundInit,
    clearCache: clearAnnouncementReadCache
  }
}
