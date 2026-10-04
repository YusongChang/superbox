import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import axios from 'axios'
import { useAuthStore } from '~/stores/auth'

vi.mock('axios')

describe('Auth Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    // 重置實作（不只清除呼叫紀錄），避免 mockResolvedValue 洩漏至後續案例
    vi.resetAllMocks()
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
  })

  describe('入口站專用契約', () => {
    it('不再提供 loginWithToken 與 verifyToken', () => {
      const store = useAuthStore()
      expect((store as Record<string, unknown>).loginWithToken).toBeUndefined()
      expect((store as Record<string, unknown>).verifyToken).toBeUndefined()
    })

    it('logout() 清除 user、token、website、assignedSiteId', () => {
      const store = useAuthStore()
      store.setUser({ studentpid: '1', name: 'Test User', depcode: '001', branch: 'Main' })
      store.setToken('fake-token')
      store.setWebsite('superbox')
      store.assignedSiteId = 4

      store.logout()

      expect(store.user).toBeNull()
      expect(store.token).toBeNull()
      expect(store.website).toBeNull()
      expect(store.assignedSiteId).toBeNull()
    })

    it('logout(true) 保留 website，其餘清除', () => {
      const store = useAuthStore()
      store.setUser({ studentpid: '1', name: 'Test User', depcode: '001', branch: 'Main' })
      store.setToken('fake-token')
      store.setWebsite('easylearn')
      store.assignedSiteId = 4

      store.logout(true)

      expect(store.website).toBe('easylearn')
      expect(store.user).toBeNull()
      expect(store.token).toBeNull()
      expect(store.assignedSiteId).toBeNull()
    })

    describe('sessionStorage 防導向迴圈計數器', () => {
      afterEach(() => {
        sessionStorage.removeItem('auth_redirect_count')
      })

      it('logout() 不再處理 sessionStorage 的 auth_redirect_count', () => {
        sessionStorage.setItem('auth_redirect_count', '2')
        const store = useAuthStore()
        store.setToken('fake-token')

        store.logout()

        expect(sessionStorage.getItem('auth_redirect_count')).toBe('2')
      })
    })

    describe('performSiteRedirect 目標網址', () => {
      let replaceSpy: ReturnType<typeof vi.fn>
      const originalLocation = window.location

      beforeEach(() => {
        replaceSpy = vi.fn()
        Object.defineProperty(window, 'location', {
          configurable: true,
          value: {
            href: 'http://localhost:3000/login',
            protocol: 'http:',
            port: '3000',
            replace: replaceSpy
          }
        })
      })

      afterEach(() => {
        Object.defineProperty(window, 'location', {
          configurable: true,
          value: originalLocation
        })
      })

      it('forcedSiteId 優先於分流 API 回傳的站點', async () => {
        const store = useAuthStore()
        store.setToken('fake-token')
        store.setUser({ studentpid: '1', name: 'Test User', depcode: '001', branch: 'Main' })
        store.setForcedSiteId(3)
        vi.mocked(axios.get).mockResolvedValueOnce({
          data: { error_code: 0, assign_site_id: 5 }
        })

        await store.performSiteRedirect('superbox')

        expect(replaceSpy).toHaveBeenCalledTimes(1)
        const url = String(replaceSpy.mock.calls[0]![0])
        expect(url).toMatch(/\/\/superbox3\./)
        expect(url).not.toMatch(/\/\/superbox5\./)
        expect(url).toContain('token=fake-token')
      })

      it('分流 API 回傳第 7 站時，導向網址絕不含第 7 站主機名', async () => {
        const store = useAuthStore()
        store.setToken('fake-token')
        vi.mocked(axios.get)
          .mockResolvedValueOnce({ data: { error_code: 0, assign_site_id: 7 } })
          .mockResolvedValueOnce({ data: { ip_suffix: '80' } })

        await store.performSiteRedirect('easylearn')

        expect(replaceSpy).toHaveBeenCalledTimes(1)
        const url = String(replaceSpy.mock.calls[0]![0])
        expect(url).not.toMatch(/\/\/easylearn7\./)
        expect(url).toMatch(/\/\/easylearn(1|2|3)\./)
      })

      it('跳轉前呼叫 logout(true)：清除 token 但保留 website', async () => {
        const store = useAuthStore()
        store.setToken('fake-token')
        store.setUser({ studentpid: '1', name: 'Test User', depcode: '001', branch: 'Main' })
        store.setWebsite('easylearn')
        vi.mocked(axios.get).mockResolvedValueOnce({
          data: { error_code: 0, assign_site_id: 2 }
        })

        await store.performSiteRedirect('easylearn')

        expect(store.website).toBe('easylearn')
        expect(store.token).toBeNull()
        expect(store.user).toBeNull()
        expect(store.assignedSiteId).toBeNull()
      })

      it('導向網址契約：協定、主機名、token 與 user 參數內容', async () => {
        const store = useAuthStore()
        const token = 'a+b/c=d'
        store.setToken(token)
        store.setUser({
          studentpid: 'S123',
          name: '王小明',
          depcode: '001',
          branch: '台北',
          website: 'superbox',
          check: 'abc',
          course: [{ CourseSeq: '1', CourseName: 'x', Subject: [] }]
        })
        store.setForcedSiteId(3)
        vi.mocked(axios.get).mockResolvedValueOnce({
          data: { error_code: 0, assign_site_id: 5 }
        })

        await store.performSiteRedirect('superbox')

        expect(replaceSpy).toHaveBeenCalledTimes(1)
        const url = new URL(String(replaceSpy.mock.calls[0]![0]))
        // 測試環境 import.meta.dev 為 false，走正式網域分支
        expect(url.protocol).toBe('https:')
        expect(url.hostname).toBe('superbox3.aivod.com.tw')

        expect(url.searchParams.get('token')).toBe(token)

        const userParam = url.searchParams.get('user')
        expect(userParam).not.toBeNull()
        const decoded = JSON.parse(decodeURIComponent(atob(userParam!)))
        expect(decoded).toEqual({
          studentpid: 'S123',
          name: '王小明',
          depcode: '001',
          branch: '台北',
          website: 'superbox',
          check: 'abc',
          siteId: 3
        })
        expect(decoded).not.toHaveProperty('course')

        // forcedSiteId 使用後即清除
        expect(store.forcedSiteId).toBeNull()
      })
    })
  })
})
