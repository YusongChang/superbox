import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import axios from 'axios'
import { useAuthStore } from '~/stores/auth'
import { useCurrentSubjectStore } from '~/stores/currentSubject'
import { useAiConversationStore } from '~/stores/aiConversation'

vi.mock('axios')

describe('Auth Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
  })

  it('initializes with null user and token', () => {
    const store = useAuthStore()
    expect(store.user).toBeNull()
    expect(store.token).toBeFalsy()
    expect(store.isAuthenticated).toBe(false)
  })

  it('sets user and token correctly', () => {
    const store = useAuthStore()
    const user = { studentpid: '1', name: 'Test User', depcode: '001', branch: 'Main' }
    const token = 'fake-token'

    store.setUser(user)
    store.setToken(token)

    expect(store.user).toEqual(user)
    expect(store.token).toBe(token)
    expect(store.isAuthenticated).toBe(true)
  })

  it('logs out correctly', () => {
    const store = useAuthStore()
    store.setUser({ studentpid: '1', name: 'Test User', depcode: '001', branch: 'Main' })
    store.setToken('fake-token')

    store.logout()

    expect(store.user).toBeNull()
    expect(store.token).toBeNull()
    expect(store.isAuthenticated).toBe(false)
  })

  it('登出時清除當前科目', () => {
    const subjectStore = useCurrentSubjectStore()
    subjectStore.setCurrent(1001, 'SUB-A')
    const store = useAuthStore()

    store.logout()

    expect(subjectStore.classId).toBe('')
    expect(subjectStore.subjectId).toBe('')
  })

  it('登出時清除 AI 對話', () => {
    const aiStore = useAiConversationStore()
    aiStore.save('SUBJ-A', 'user-1', 'sess-1', [{ role: 'user', content: '你好' }])
    expect(aiStore.conversationFor('SUBJ-A', 'user-1')).not.toBeNull()
    const store = useAuthStore()

    store.logout()

    expect(aiStore.conversationFor('SUBJ-A', 'user-1')).toBeNull()
    expect(aiStore.subject).toBe('')
    expect(aiStore.owner).toBe('')
    expect(aiStore.savedAt).toBe(0)
    expect(aiStore.sessionId).toBeNull()
    expect(aiStore.messages).toEqual([])
  })

  describe('分站分配與防範導引至第 7 站', () => {
    it('setForcedSiteId 應支援第 10 站並拒絕設定為第 7 站', () => {
      const store = useAuthStore()
      store.setForcedSiteId(7)
      expect(store.forcedSiteId).toBeNull()

      store.setForcedSiteId(10)
      expect(store.forcedSiteId).toBe(10)

      store.setForcedSiteId(7)
      expect(store.forcedSiteId).toBeNull()
    })

    it('分流 API 回傳有效站點時正常指派', async () => {
      const store = useAuthStore()
      vi.mocked(axios.get).mockResolvedValueOnce({
        data: { error_code: 0, assign_site_id: 5 }
      })

      const siteId = await store.fetchAssignedSite()
      expect(siteId).toBe(5)
      expect(store.assignedSiteId).toBe(5)
    })

    it('分流 API 若回傳第 7 站（不存在），應觸發備援且不指派第 7 站', async () => {
      const store = useAuthStore()
      // 第一次請求分流 API 回傳 7，備援請求 /api/server-ip 回傳 suffix '80'
      vi.mocked(axios.get)
        .mockResolvedValueOnce({
          data: { error_code: 0, assign_site_id: 7 }
        })
        .mockResolvedValueOnce({
          data: { ip_suffix: '80' }
        })

      const siteId = await store.fetchAssignedSite()
      expect(siteId).not.toBe(7)
      expect([1, 2, 3]).toContain(siteId)
      expect(store.assignedSiteId).toBe(siteId)
    })

    it('備援隨機分配在其他 IP 情況下絕不產生第 7 站且包含 1~10 站', async () => {
      const store = useAuthStore()
      vi.mocked(axios.get).mockResolvedValue({
        data: { ip_suffix: '99' }
      })

      for (let i = 0; i < 50; i++) {
        const siteId = await store.getRandomSiteIdByIp()
        expect(siteId).not.toBe(7)
        expect([1, 2, 3, 4, 5, 6, 8, 9, 10]).toContain(siteId)
      }
    })
  })

  describe('登入過期提示不得顯示後端原始訊息', () => {
    const RAW_MESSAGE = 'SQLSTATE[23000]: raw backend text'
    const SESSION_EXPIRED_TEXT = '登入狀態已過期，請重新登入。'

    let warnSpy: ReturnType<typeof vi.spyOn>

    beforeEach(() => {
      // 401 / 驗證失敗時會把後端訊息輸出至 console，測試中靜音避免干擾輸出
      warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    })

    afterEach(() => {
      warnSpy.mockRestore()
    })

    it('triggerSessionExpired() 無參數呼叫時，使用固定前端文案並標記 session 過期', () => {
      const store = useAuthStore()
      expect(store.isSessionExpired).toBe(false)
      expect(store.sessionExpireMessage).toBe('')

      store.triggerSessionExpired()

      expect(store.sessionExpireMessage).toBe(SESSION_EXPIRED_TEXT)
      expect(store.isSessionExpired).toBe(true)
    })

    it('即使舊有呼叫端誤傳入後端訊息，也只會顯示固定文案', () => {
      const store = useAuthStore()

      // 契約：triggerSessionExpired 不接受參數；以轉型模擬遺留呼叫端傳入原始訊息
      ;(store.triggerSessionExpired as unknown as (message?: string) => void)(RAW_MESSAGE)

      expect(store.sessionExpireMessage).toBe(SESSION_EXPIRED_TEXT)
      expect(store.sessionExpireMessage).not.toContain(RAW_MESSAGE)
      expect(store.isSessionExpired).toBe(true)
    })

    it('心跳驗證回應 401 且帶有後端訊息時，顯示固定文案而非原始訊息', async () => {
      const store = useAuthStore()
      store.setToken('fake-token')
      vi.mocked(axios.post).mockRejectedValueOnce({
        response: { status: 401, data: { message: RAW_MESSAGE } }
      })

      const result = await store.verifyToken()

      expect(axios.post).toHaveBeenCalledTimes(1)
      expect(result).toBe(false)
      expect(store.isSessionExpired).toBe(true)
      expect(store.sessionExpireMessage).toBe(SESSION_EXPIRED_TEXT)
      expect(store.sessionExpireMessage).not.toContain(RAW_MESSAGE)
    })

    it('心跳驗證回應 401 且無任何訊息時，同樣顯示固定文案', async () => {
      const store = useAuthStore()
      store.setToken('fake-token')
      vi.mocked(axios.post).mockRejectedValueOnce({ response: { status: 401 } })

      const result = await store.verifyToken()

      expect(result).toBe(false)
      expect(store.isSessionExpired).toBe(true)
      expect(store.sessionExpireMessage).toBe(SESSION_EXPIRED_TEXT)
    })

    it('心跳驗證成功時不會觸發過期狀態', async () => {
      const store = useAuthStore()
      store.setToken('fake-token')
      vi.mocked(axios.post).mockResolvedValueOnce({ data: { error_code: 0 } })

      const result = await store.verifyToken()

      expect(result).toBe(true)
      expect(store.isSessionExpired).toBe(false)
      expect(store.sessionExpireMessage).toBe('')
    })
  })
})
