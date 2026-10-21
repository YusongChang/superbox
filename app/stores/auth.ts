import { defineStore } from 'pinia'
import axios from 'axios'
import type { User, AssignSiteResponse, HeartbeatResponse, ApiAppConfig } from '~/types'
import { useCourseStore } from '~/stores/course'
import { useSpeedStore } from '~/stores/speed'
import { useCurrentSubjectStore } from '~/stores/currentSubject'
import { useAiConversationStore } from '~/stores/aiConversation'
import { useUiStore } from '~/stores/ui'
import { clearCourseCache } from '~/composables/useCourseCache'
import { clearFavoriteCache } from '~/composables/useFavoriteCache'
import { API_TIMEOUT } from '~/utils/apiPolicy'

// API 端點常數
const ASSIGN_SITE_API = 'https://cms89.aivod.com.tw:4431/api/assign-site'
const HEARTBEAT_API = 'https://cms89.aivod.com.tw:4431/api/heartbeat'
const RETRY_DELAY = 1000 // 重試間隔 1 秒
// 可用分站列表（排除不存在的第 7 站）
const AVAILABLE_SITES = [1, 2, 3, 4, 5, 6, 8, 9, 10] as const

// 延遲工具函式
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

export const useAuthStore = defineStore('auth', () => {
  const user = ref<User | null>(null)
  const token = ref<string | null>(null)
  const website = ref<'superbox' | 'easylearn' | null>(null)
  const assignedSiteId = ref<number | null>(null)
  const forcedSiteId = ref<number | null>(null)
  const isSessionExpired = ref(false)
  const sessionExpireMessage = ref('')
  const isRedirecting = ref(false)

  const uiStore = useUiStore()

  const isAuthenticated = computed(() => !!token.value)

  const appConfig = useAppConfig() as ApiAppConfig
  const websiteProperties = computed(() => {
    const brands = appConfig.brands || {}
    if (website.value === 'superbox') return brands.superbox
    if (website.value === 'easylearn') return brands.easylearn
    return brands.default
  })

  function setUser(newUser: User) {
    user.value = newUser
  }

  function setToken(newToken: string) {
    token.value = newToken
  }

  function setWebsite(newWebsite: 'superbox' | 'easylearn' | null) {
    website.value = newWebsite
  }

  function setForcedSiteId(id: number | null) {
    if (id === 7) {
      forcedSiteId.value = null
      return
    }
    forcedSiteId.value = id
  }

  function setIsRedirecting(value: boolean) {
    isRedirecting.value = value
  }

  /**
   * 呼叫分流 API 取得指派的站點 ID
   * 若 API 失敗、回傳 error_code != 0 或指派第 7 站（不存在），則執行備援隨機分配
   */
  async function fetchAssignedSite(): Promise<number> {
    try {
      const response = await axios.get<AssignSiteResponse>(ASSIGN_SITE_API, {
        headers: {
          Authorization: token.value ? `Bearer ${token.value}` : undefined
        },
        timeout: API_TIMEOUT.background,
      })

      const data = response.data

      // 只有 error_code === 0 且 site_id 不為 7（第 7 站不存在）才視為成功
      if (data.error_code === 0 && data.assign_site_id && data.assign_site_id !== 7) {
        assignedSiteId.value = data.assign_site_id
        return data.assign_site_id
      }

      // 失敗或回傳第 7 站時執行備援邏輯：依主機 IP 分組
      return await getRandomSiteIdByIp()
    } catch (error) {
      // API 請求失敗，執行備援邏輯
      console.warn('分流 API 請求失敗，使用主機 IP 分組隨機站點分配', error)
      return await getRandomSiteIdByIp()
    }
  }

  /**
   * 依主機 IP 最後一段決定隨機站點範圍
   * IP 尾碼 80 → 1-3 站，IP 尾碼 90 → 4-6 站，其他 → 1-10 站（排除第 7 站）
   */
  async function getRandomSiteIdByIp(): Promise<number> {
    let ipSuffix: string | null = null

    try {
      const res = await axios.get<{ ip_suffix: string | null }>('/api/server-ip')
      ipSuffix = res.data.ip_suffix
    } catch (err) {
      console.warn('無法取得主機 IP 資訊，使用完整隨機分配', err)
    }

    let siteId: number

    if (ipSuffix === '80') {
      // 主機 IP 尾碼 80 → 隨機 1-3 站
      siteId = Math.floor(Math.random() * 3) + 1
    } else if (ipSuffix === '90') {
      // 主機 IP 尾碼 90 → 隨機 4-6 站
      siteId = Math.floor(Math.random() * 3) + 4
    } else {
      // 其他情況 → 隨機 1-10 站（第 7 站不存在，排除 7 站）
      siteId = AVAILABLE_SITES[Math.floor(Math.random() * AVAILABLE_SITES.length)] ?? 1
    }

    console.log(`[分流備援] 主機 IP 尾碼: ${ipSuffix}，分配站點: ${siteId}`)
    assignedSiteId.value = siteId
    return siteId
  }

  /**
   * 執行登入後的站點分配與跳轉邏輯
   * @param brand 品牌名稱 (superbox | easylearn)
   * @param _returnTo 可選的返回路徑
   */
  async function performSiteRedirect(brand: 'superbox' | 'easylearn', _returnTo?: string | null): Promise<void> {
    // 取得分配的站點 ID
    let siteId = await fetchAssignedSite()

    // 若有強制的站點 ID，則優先使用 (如透過 ch 參數指定)，但排除不存在的第 7 站
    if (forcedSiteId.value && forcedSiteId.value >= 1 && forcedSiteId.value <= 10 && forcedSiteId.value !== 7) {
      siteId = forcedSiteId.value
      forcedSiteId.value = null // 使用後即清理
    }

    // 確保最終 siteId 絕不為 7（預防導引至不存在的第 7 站）
    if (siteId === 7) {
      siteId = AVAILABLE_SITES[Math.floor(Math.random() * AVAILABLE_SITES.length)] ?? 1
      assignedSiteId.value = siteId
    }

    // 組合目標網址
    let targetDomain = `https://${brand}${siteId}.aivod.com.tw`
    if (import.meta.dev && import.meta.client) {
      const requestURL = new URL(window.location.href)
      const portStr = requestURL.port ? `:${requestURL.port}` : ''
      const protocol = requestURL.protocol || 'http:'
      targetDomain = `${protocol}//${brand}${siteId}.localhost${portStr}`
    }

    // 將 token 和 user 資訊經 Base64 編碼後附加於 URL
    // 使用 encodeURIComponent + btoa 處理 Unicode 字元（如中文名稱）
    // 將 siteId 一併加入，以便子網域接收後可用於心跳驗證
    // 注意：course 資料已由 courseStore 管理跨域 Cookie，不經 URL 傳遞
    const { course: _course, ...userWithoutCourse } = user.value || {}
    const userWithSiteId = { ...userWithoutCourse, siteId }
    const userJson = JSON.stringify(userWithSiteId)
    const userBase64 = btoa(encodeURIComponent(userJson))

    // 組合完整 URL
    const redirectUrl = `${targetDomain}?token=${encodeURIComponent(token.value || '')}&user=${encodeURIComponent(userBase64)}`

    // 若存在 return_to 參數，附加原始路徑
    // if (returnTo) {
    //   redirectUrl += `&return_to=${encodeURIComponent(returnTo)}`
    // }

    // 執行跳轉
    if (import.meta.client) {
      // 在跳轉前清除當前網域的登入資訊
      // 傳入 keepWebsite=true，避免 website 被清除導致 UI 品牌閃爍
      logout(true)
      window.location.replace(redirectUrl)
    }
  }

  /**
   * 透過 URL 參數中的 token 與 user 資訊進行登入
   * @param tokenValue URL 中的 token 值
   * @param base64User Base64 編碼的使用者資訊
   */
  function loginWithToken(tokenValue: string, base64User: string): boolean {
    try {
      // 強制清除舊的 Cookie 與暫存
      logout(true)

      // 解碼 Base64 使用者資訊
      // 配合 encodeURIComponent + btoa 編碼，需先 atob 再 decodeURIComponent
      const userJson = decodeURIComponent(atob(base64User))
      const userData: User = JSON.parse(userJson)

      // 存入 store（course 資料由 courseStore 透過跨域 Cookie 管理，不在此處理）
      token.value = tokenValue
      user.value = userData

      // 從解碼的使用者資訊中取出 siteId 並設定
      if (userData.siteId) {
        assignedSiteId.value = userData.siteId
      }

      // 根據使用者資訊設定網站
      if (userData.website) {
        website.value = userData.website as 'superbox' | 'easylearn'
      }

      return true
    } catch (error) {
      console.error('Token 登入失敗：無法解析使用者資訊', error)
      return false
    }
  }

  /**
   * 驗證 Token 有效性 (心跳 API)
   * @param retries 剩餘重試次數 (預設 0 = 不重試，用於週期性檢查)
   * 
   * 錯誤分類：
   * - error_code !== 0：明確的驗證失敗，觸發重試或登出
   * - 網路錯誤 (無法連線)：保持登入狀態，不登出
   */
  async function verifyToken(retries: number = 0): Promise<boolean> {
    if (!token.value) {
      return false
    }

    try {
      const response = await axios.post<HeartbeatResponse>(HEARTBEAT_API, { site_id: assignedSiteId.value, client: 'web' }, {
        headers: {
          Authorization: `Bearer ${token.value}`
        },
        timeout: API_TIMEOUT.background,
      })

      const data = response.data

      // 驗證成功
      if (data.error_code === 0) {
        return true
      }

      // 明確的驗證失敗 (error_code !== 0)
      console.warn(`Token 驗證失敗 (error_code: ${data.error_code}):`, data.message)

      // 若有剩餘重試次數，等待後重試
      if (retries > 0) {
        console.log(`重試驗證 Token... 剩餘次數: ${retries}`)
        await delay(RETRY_DELAY)
        return verifyToken(retries - 1)
      }

      // 重試耗盡，執行登出
      await handleTokenExpired()
      return false
    } catch (error: unknown) {
      const err = error as { response?: { status?: number; data?: { message?: string } }; message?: string }
      // 區分錯誤類型
      const isNetworkError = !err.response // 無 response 表示網路層錯誤

      if (isNetworkError) {
        // 網路連線問題 (DNS/斷線等)，不登出，保持登入狀態
        console.warn('心跳 API 請求失敗（網路問題），暫時保持登入狀態', err.message)
        return true
      }

      // HTTP 錯誤 (401, 403, 5xx 等)
      const status = err.response?.status
      console.warn(`心跳 API 回傳 HTTP ${status}`)
      if (status === 401) {
        // 觸發全域 Session 過期狀態，由 UI 層 (如 app.vue) 攔截顯示對話框
        // 後端回傳的原始訊息僅輸出至 console，不顯示給使用者
        const rawMessage = err.response?.data?.message
        if (rawMessage) console.warn('心跳 API 401 後端訊息:', rawMessage)
        triggerSessionExpired()
        return false
      } else if (status === 403) {// 403 視為明確的認證失敗
        if (retries > 0) {
          console.log(`重試驗證 Token... 剩餘次數: ${retries}`)
          await delay(RETRY_DELAY)
          return verifyToken(retries - 1)
        }
        await handleTokenExpired()
        return false
      }

      // 5xx 伺服器錯誤，保持登入狀態
      console.warn('伺服器錯誤，暫時保持登入狀態')
      return true
    }
  }

  /**
   * 觸發 Session 過期狀態，供全域 Dialog 攔截
   * 提示訊息固定為前端文案，不使用後端回傳的原始訊息
   */
  function triggerSessionExpired() {
    if (import.meta.client) {
      sessionExpireMessage.value = '登入狀態已過期，請重新登入。'
      isSessionExpired.value = true
    }
  }

  /**
   * 執行完整的登出流程並導向登入頁（含遮罩與延遲）
   * 用於使用者手動點擊「登出」的情況
   */
  async function logoutWithRedirect(): Promise<void> {
    await _performLogoutFlow()
  }

  /**
   * 處理 Token 過期的情況
   * 清除本地資訊並導向回主網域登入頁
   */
  async function handleTokenExpired(): Promise<void> {
    await _performLogoutFlow()
  }

  /**
   * 內部的登出核心流程
   * 包含：顯示遮罩 -> 清除狀態 -> 延遲 -> 頁面跳轉
   */
  async function _performLogoutFlow(): Promise<void> {
    // 顯示全螢幕登出遮罩 (定義於 app.vue)
    uiStore.isLoggingOut = true

    // 在清除狀態前，先獲取當前品牌，以便決定跳換後的 URL
    const web = website.value

    // 執行資料清除
    logout()

    // 延遲動畫，讓使用者看到「登出中...」遮罩
    await delay(1000)

    // 導向該品牌的登入頁
    if (import.meta.client) {
      let targetUrl = `https://${web || 'superbox'}.aivod.com.tw/login`
      if (import.meta.dev) {
        const requestURL = new URL(window.location.href)
        const portStr = requestURL.port ? `:${requestURL.port}` : ''
        const protocol = requestURL.protocol || 'http:'
        targetUrl = `${protocol}//${web || 'superbox'}.localhost${portStr}/login`
      }
      window.location.replace(targetUrl)
    }
  }

  /**
   * 登出並清理使用者資訊
   * @param keepWebsite 是否保留 website（用於跳轉時避免品牌閃爍）
   */
  function logout(keepWebsite = false) {
    user.value = null
    token.value = null
    if (!keepWebsite) {
      website.value = null
    }
    assignedSiteId.value = null

    // 清除課程資料暫存
    const courseStore = useCourseStore()
    courseStore.clearCourseData()

    // 清除測速數據暫存，確保下一位使用者能觸發自動測速
    const speedStore = useSpeedStore()
    speedStore.$reset()

    // 清除重導計數 (Circuit Breaker) 暫存
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.removeItem('auth_redirect_count')
    }

    // 清除影片名稱暫存
    clearCourseCache()

    // 清除收藏影片暫存
    clearFavoriteCache()

    // 清除當前課程 / 科目選擇
    useCurrentSubjectStore().clear()

    // 清除 AI 助教對話紀錄
    useAiConversationStore().clear()
  }

  return {
    user,
    token,
    website,
    assignedSiteId,
    forcedSiteId,
    isSessionExpired,
    sessionExpireMessage,
    isRedirecting,
    isAuthenticated,
    websiteProperties,
    setUser,
    setToken,
    setWebsite,
    setForcedSiteId,
    setIsRedirecting,
    fetchAssignedSite,
    getRandomSiteIdByIp,
    performSiteRedirect,
    loginWithToken,
    verifyToken,
    triggerSessionExpired,
    handleTokenExpired,
    logoutWithRedirect,
    logout,
  }
}, {
  // 改用 Cookie 儲存，讓 SSR 伺服器端也能讀到相同狀態，避免 Hydration mismatch
  // 注意：不設定 domain，Cookie 僅在當前網域有效（身分資料隔離）
  // 課程資料由 courseStore 透過跨域 Cookie (.aivod.com.tw) 獨立管理
  persist: {
    storage: piniaPluginPersistedstate.cookies({
      maxAge: 60 * 60 * 24, // Cookie 有效期 1 天（秒）
      sameSite: 'lax',
    }),
    // 過期提示為暫時性 UI 狀態，不寫入 cookie，避免舊 cookie 內殘留的訊息或旗標在重新載入／重新登入後再次顯示
    omit: ['isSessionExpired', 'sessionExpireMessage']
  }
})