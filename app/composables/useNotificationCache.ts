import LZString from 'lz-string'
import { useAuthStore } from '~/stores/auth'
import { useBackendApi } from '~/composables/useBackendApi'

/** API 回傳的推播通知項目 */
export interface ApiNotificationItem {
  id: number
  title: string
  body: string
  status: string
  error_code: number
  message: string
  azure_status: number
  created_at: string
}

/** API 回傳的推播列表回應格式 */
interface NotificationListResponse {
  success: boolean
  message: string
  data: {
    list: ApiNotificationItem[]
    pagination: {
      current_page: number
      per_page: number
      total: number
      last_page: number
    }
  }
}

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
   * 標記指定通知為已讀
   * @param id 推播通知 ID
   */
  const markAsRead = (id: number) => {
    if (readStatusMap.value[id]) return // 已經是已讀，不重複操作
    readStatusMap.value[id] = true
    saveReadStatus()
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
      await fetchNotifications()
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
    markAsRead,
    isRead,
    fetchNotifications,
    backgroundInit,
    clearCache: clearNotificationReadCache
  }
}
