import LZString from 'lz-string'
import { useAuthStore } from '~/stores/auth'
import { useBackendApi } from '~/composables/useBackendApi'
import type { ApiNotificationItem, NotificationListResponse } from '~/types'
import {
  fetchCloudReads,
  postCloudRead,
  runWithConcurrency,
  READ_BATCH_CONCURRENCY,
  type CloudReadType,
} from '~/utils/cloudRead'

export type { ApiNotificationItem }

/** 推播通知的已讀種類：一般推播（push）或私訊推播（private_push） */
export type NotificationReadType = Extract<CloudReadType, 'push' | 'private_push'>

/** 推播項目的已讀身分：決定送給雲端的 type、id，以及本機對照表的歸屬 */
export interface NotificationReadIdentity {
  type: NotificationReadType
  /** 一般推播為項目 id，私訊推播為 notificationId，一律為字串 */
  id: string
}

const NOTIFICATION_READ_TYPES: readonly NotificationReadType[] = ['push', 'private_push']

/**
 * 判斷推播項目的已讀身分（唯一判斷處，列表頁／Navbar／快取共用）
 * - notificationId 為 null / undefined / 空白字串，或數值為 0（含字串 '0'）→ 一般推播，以項目 id 記錄
 * - 其他值 → 私訊推播，以 notificationId（轉字串）記錄
 * 兩種推播的 ID 屬於不同編號空間，可能撞號，因此已讀狀態必須分開存放
 */
export const getReadIdentity = (item: ApiNotificationItem): NotificationReadIdentity => {
  const raw = item.notificationId
  const isPrivate = raw !== null && raw !== undefined && String(raw).trim() !== '' && Number(raw) !== 0
  if (isPrivate) return { type: 'private_push', id: String(raw).trim() }
  return { type: 'push', id: String(item.id) }
}

/** 是否為私訊推播 */
export const isPrivateNotification = (item: ApiNotificationItem): boolean =>
  getReadIdentity(item).type === 'private_push'

// === 模組層級狀態（單例共享） ===
const notifications = ref<ApiNotificationItem[]>([])
const isSyncing = ref(false)
const totalRecords = ref(0)
const lastPage = ref(1)
/** 已讀狀態對照表：依推播種類分開存放 (id → true)，避免一般推播與私訊推播撞號 */
const readMaps = ref<Record<NotificationReadType, Record<string, boolean>>>({ push: {}, private_push: {} })

const NOTIFICATION_READ_KEY_PREFIX = 'notification_read_status'

/**
 * 各推播種類在快取鍵名中的標記
 * 一般推播維持既有鍵名（空字串），既有使用者的本機已讀紀錄不受影響
 */
const CACHE_KEY_MARKER: Record<NotificationReadType, string> = {
  push: '',
  private_push: 'private_',
}

/** 背景初始化單例 Promise，防止 Navbar 與 index.vue 同時觸發多次 */
let initPromise: Promise<void> | null = null

// 獨立的清除函式，不依賴 Vue/Nuxt context
// 遍歷 localStorage 清除所有含前綴的項目（兩種推播的鍵名都含此前綴）
// 注意：登出時刻意不呼叫，已讀快取依帳號分鍵保存，重新登入後仍可沿用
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

  /** 依品牌、推播種類與學生帳號產生快取鍵名 */
  const getCacheKey = (type: NotificationReadType) => {
    const brand = authStore.website || 'superbox'
    const studentCheck = authStore.user?.check || authStore.user?.studentpid
    return `${brand}_${CACHE_KEY_MARKER[type]}${NOTIFICATION_READ_KEY_PREFIX}_${studentCheck}`
  }

  /** 讀取並解壓縮單一快取鍵，失敗時回傳空物件 */
  const loadCompressed = (key: string): Record<string, boolean> => {
    const compressed = localStorage.getItem(key)
    if (!compressed) return {}
    try {
      const decompressed = LZString.decompressFromUTF16(compressed)
      if (!decompressed) return {}
      return JSON.parse(decompressed) as Record<string, boolean>
    } catch (e) {
      console.error('[useNotificationCache] 讀取已讀快取時發生錯誤:', e)
      return {}
    }
  }

  /**
   * 從 localStorage 載入已讀狀態（lz-string 解壓縮）
   */
  const loadReadStatus = () => {
    if (!import.meta.client) return
    NOTIFICATION_READ_TYPES.forEach((type) => {
      readMaps.value[type] = loadCompressed(getCacheKey(type))
    })
  }

  /**
   * 將已讀狀態寫入 localStorage（lz-string 壓縮）
   */
  const saveReadStatus = () => {
    if (!import.meta.client) return
    NOTIFICATION_READ_TYPES.forEach((type) => {
      localStorage.setItem(getCacheKey(type), LZString.compressToUTF16(JSON.stringify(readMaps.value[type])))
    })
  }

  /** 依已讀身分查詢對照表 */
  const isIdentityRead = ({ type, id }: NotificationReadIdentity): boolean => !!readMaps.value[type][id]

  /** 依已讀身分寫入對照表 */
  const setIdentityRead = ({ type, id }: NotificationReadIdentity, value: boolean) => {
    readMaps.value[type][id] = value
  }

  /**
   * 從雲端取得已讀 ID 並與本機合併（聯集）
   * 讀取失敗時保留本機狀態，不視為全部未讀
   */
  const syncCloudReads = async (): Promise<void> => {
    const reads = await fetchCloudReads(authStore.token)
    if (!reads) return
    let changed = false
    NOTIFICATION_READ_TYPES.forEach((type) => {
      reads[type].forEach((rawId) => {
        const identity = { type, id: String(rawId).trim() }
        if (identity.id && !isIdentityRead(identity)) {
          setIdentityRead(identity, true)
          changed = true
        }
      })
    })
    if (changed) saveReadStatus()
  }

  /**
   * 判斷指定推播項目是否已讀
   * @param item 推播項目（一般推播或私訊推播）
   */
  const isRead = (item: ApiNotificationItem): boolean => {
    return isIdentityRead(getReadIdentity(item))
  }

  /**
   * 標記指定推播項目為已讀（樂觀更新）
   * 先更新畫面與本機快取，再非同步寫入雲端；最終寫入失敗則回滾
   * @param item 推播項目（一般推播或私訊推播）
   */
  const markAsRead = async (item: ApiNotificationItem): Promise<void> => {
    const identity = getReadIdentity(item)
    if (isIdentityRead(identity)) return // 已經是已讀，不重複操作
    setIdentityRead(identity, true)
    saveReadStatus()
    const ok = await postCloudRead(authStore.token, identity.type, identity.id)
    if (!ok) {
      setIdentityRead(identity, false)
      saveReadStatus()
    }
  }

  /** 批次標記已讀：限制併發數，各筆獨立重試與回滾 */
  const markMultipleAsRead = async (items: ApiNotificationItem[]): Promise<void> => {
    const unreadItems = items.filter((item) => !isRead(item))
    await runWithConcurrency(unreadItems, READ_BATCH_CONCURRENCY, markAsRead)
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

  /** 是否有任何未讀推播通知（涵蓋一般推播與私訊推播） */
  const hasUnread = computed(() => {
    return notifications.value.some((n: ApiNotificationItem) => !isRead(n))
  })

  return {
    notifications,
    isSyncing,
    totalRecords,
    lastPage,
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
