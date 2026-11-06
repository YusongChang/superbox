import LZString from 'lz-string'
import { useAuthStore } from '~/stores/auth'
import { useBackendApi } from '~/composables/useBackendApi'
import type { ApiNotificationItem, NotificationListResponse } from '~/types'
import {
  fetchCloudReads,
  postCloudRead,
  runWithConcurrency,
  READ_BATCH_CONCURRENCY,
} from '~/utils/cloudRead'

export type { ApiNotificationItem }

// === 模組層級狀態（單例共享） ===
const notifications = ref<ApiNotificationItem[]>([])
const isSyncing = ref(false)
const totalRecords = ref(0)
const lastPage = ref(1)
/** 已讀狀態對照表 (id → true) */
const readStatusMap = ref<Record<number, boolean>>({})

const NOTIFICATION_READ_KEY_PREFIX = 'notification_read_status'

/** 背景初始化單例 Promise，防止 Navbar 與 index.vue 同時觸發多次 */
let initPromise: Promise<void> | null = null

// 獨立的清除函式，不依賴 Vue/Nuxt context
// 遍歷 localStorage 清除所有匹配前綴的項目（處理登出時無法取得帳號的情況）
export const clearNotificationReadCache = () => {
  if (import.meta.client) {
    const keysToRemove: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.includes(NOTIFICATION_READ_KEY_PREFIX)) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach(key => localStorage.removeItem(key))
  }
}

export const useNotificationCache = () => {
  const authStore = useAuthStore()
  const api = useBackendApi()

  // 動態產生帶帳號前綴的快取鍵名
  const getCacheKey = () => {
    const brand = authStore.website || 'superbox'
    const studentCheck = authStore.user?.check || authStore.user?.studentpid
    return `${brand}_${NOTIFICATION_READ_KEY_PREFIX}_${studentCheck}`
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
      console.error('[useNotificationCache] 讀取已讀快取時發生錯誤:', e)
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
    reads.push.forEach((rawId) => {
      const id = Number(rawId)
      if (!isNaN(id) && !readStatusMap.value[id]) {
        readStatusMap.value[id] = true
        changed = true
      }
    })
    if (changed) saveReadStatus()
  }

  /**
   * 標記指定通知為已讀（樂觀更新）
   * 先更新畫面與本機快取，再非同步寫入雲端；最終寫入失敗則回滾
   * @param id 推播通知 ID
   */
  const markAsRead = async (id: number): Promise<void> => {
    if (readStatusMap.value[id]) return // 已經是已讀，不重複操作
    readStatusMap.value[id] = true
    saveReadStatus()
    const ok = await postCloudRead(authStore.token, 'push', id)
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
   * 判斷指定通知是否已讀
   * @param id 推播通知 ID
   */
  const isRead = (id: number): boolean => {
    return !!readStatusMap.value[id]
  }

  /**
   * 取得推播通知列表
   * @param page 頁碼
   * @param perPage 每頁筆數
   */
  const fetchNotifications = async (page: number = 1, perPage: number = 20): Promise<void> => {
    isSyncing.value = true
    try {
      const response = await api.post<NotificationListResponse>('/notification/list', {
        status: 'success',
        page,
        per_page: perPage
      })

      if (response.data.success) {
        notifications.value = response.data.data.list
        totalRecords.value = response.data.data.pagination.total
        lastPage.value = response.data.data.pagination.last_page
      } else {
        notifications.value = []
        totalRecords.value = 0
        console.error('[useNotificationCache] 取得推播列表失敗:', response.data.message)
      }
    } catch (error) {
      notifications.value = []
      totalRecords.value = 0
      console.error('[useNotificationCache] 取得推播列表失敗:', error)
    } finally {
      isSyncing.value = false
    }
  }

  /**
   * 背景初始化：載入已讀狀態 + 取得推播列表（單例 Promise 防止重複請求）
   * 供 Navbar 掛載時呼叫
   */
  const backgroundInit = async (): Promise<void> => {
    if (initPromise) return initPromise

    initPromise = (async () => {
      loadReadStatus()
      await Promise.all([fetchNotifications(), syncCloudReads()])
    })()

    return initPromise
  }

  /** 是否有任何未讀通知 */
  const hasUnread = computed(() => {
    return notifications.value.some((n: ApiNotificationItem) => !readStatusMap.value[n.id])
  })

  return {
    notifications,
    isSyncing,
    totalRecords,
    lastPage,
    readStatusMap,
    hasUnread,
    loadReadStatus,
    saveReadStatus,
    syncCloudReads,
    markAsRead,
    markMultipleAsRead,
    isRead,
    fetchNotifications,
    backgroundInit,
    clearCache: clearNotificationReadCache
  }
}
