import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import axios from 'axios'
import { useAuthStore } from '~/stores/auth'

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
})
