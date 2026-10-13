import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { nextTick } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import AppTopbar from '~/components/shell/AppTopbar.vue'
import { useUiStore } from '~/stores/ui'
import { useAuthStore } from '~/stores/auth'
import { useNotificationCache } from '~/composables/useNotificationCache'
import { useAnnouncementCache } from '~/composables/useAnnouncementCache'

// 暫存 composable 以固定的 ref 取代；測試中以 useXxxCache() 取回同一組 ref 來控制
vi.mock('~/composables/useNotificationCache', async () => {
  const { ref } = await import('vue')
  const state = { hasUnread: ref(false), backgroundInit: vi.fn() }
  return { useNotificationCache: () => state }
})
vi.mock('~/composables/useAnnouncementCache', async () => {
  const { ref } = await import('vue')
  const state = { hasAnyUnread: ref(false), backgroundInit: vi.fn() }
  return { useAnnouncementCache: () => state }
})

describe('AppTopbar', () => {
  let wrapper: VueWrapper | undefined
  const notificationCache = useNotificationCache()
  const announcementCache = useAnnouncementCache()

  const mountTopbar = async (props: { menuAlwaysVisible?: boolean } = {}) => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const w = mount(AppTopbar, {
      props,
      // 科目選單、測速、ClientOnly 不是本測試的對象
      global: { plugins: [pinia], stubs: { SubjectSwitcher: true, SpeedTest: true, ClientOnly: true } },
    })
    wrapper = w
    await flushPromises()
    await nextTick()
    return w
  }

  beforeEach(() => {
    notificationCache.hasUnread.value = false
    announcementCache.hasAnyUnread.value = false
    vi.mocked(notificationCache.backgroundInit).mockClear()
    vi.mocked(announcementCache.backgroundInit).mockClear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    wrapper?.unmount()
    wrapper = undefined
  })

  it('topbar-menu 預設有 is-mobile-only', async () => {
    const w = await mountTopbar()
    const menu = w.find('[data-testid="topbar-menu"]')
    expect(menu.exists()).toBe(true)
    expect(menu.classes()).toContain('is-mobile-only')
  })

  it('menuAlwaysVisible 為真時 topbar-menu 沒有 is-mobile-only', async () => {
    const w = await mountTopbar({ menuAlwaysVisible: true })
    const menu = w.find('[data-testid="topbar-menu"]')
    expect(menu.exists()).toBe(true)
    expect(menu.classes()).not.toContain('is-mobile-only')
  })

  it('點擊 topbar-menu 後 isMobileNavOpen 為真', async () => {
    const w = await mountTopbar()
    const ui = useUiStore()
    expect(ui.isMobileNavOpen).toBe(false)
    await w.find('[data-testid="topbar-menu"]').trigger('click')
    expect(ui.isMobileNavOpen).toBe(true)
  })

  it('topbar-menu 有 aria-haspopup，aria-expanded 隨抽屜狀態切換', async () => {
    const w = await mountTopbar()
    const ui = useUiStore()
    const menu = w.find('[data-testid="topbar-menu"]')
    expect(menu.attributes('aria-haspopup')).toBe('dialog')
    expect(menu.attributes('aria-expanded')).toBe('false')

    ui.isMobileNavOpen = true
    await nextTick()
    expect(menu.attributes('aria-expanded')).toBe('true')

    ui.isMobileNavOpen = false
    await nextTick()
    expect(menu.attributes('aria-expanded')).toBe('false')
  })

  it('點擊 topbar-notifications 開啟通知彈窗', async () => {
    const w = await mountTopbar()
    const ui = useUiStore()
    await w.find('[data-testid="topbar-notifications"]').trigger('click')
    expect(ui.activeDialog).toBe('notifications')
  })

  it('點擊 topbar-announcements 開啟公告彈窗', async () => {
    const w = await mountTopbar()
    const ui = useUiStore()
    await w.find('[data-testid="topbar-announcements"]').trigger('click')
    expect(ui.activeDialog).toBe('announcements')
  })

  it('通知：hasUnread 為真才有 notifications-unread', async () => {
    const w = await mountTopbar()
    expect(w.find('[data-testid="topbar-notifications"]').exists()).toBe(true)
    expect(w.find('[data-testid="notifications-unread"]').exists()).toBe(false)

    notificationCache.hasUnread.value = true
    await nextTick()

    expect(w.find('[data-testid="notifications-unread"]').exists()).toBe(true)
  })

  it('公告：hasAnyUnread 為真才有 announcements-unread', async () => {
    const w = await mountTopbar()
    expect(w.find('[data-testid="topbar-announcements"]').exists()).toBe(true)
    expect(w.find('[data-testid="announcements-unread"]').exists()).toBe(false)

    announcementCache.hasAnyUnread.value = true
    await nextTick()

    expect(w.find('[data-testid="announcements-unread"]').exists()).toBe(true)
  })

  it('user.name 為「王小明」時 topbar-user 顯示「小明 您好」', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    useAuthStore().setUser({ studentpid: '1', name: '王小明', depcode: '001', branch: 'Main' })
    wrapper = mount(AppTopbar, {
      global: { plugins: [pinia], stubs: { SubjectSwitcher: true, SpeedTest: true, ClientOnly: true } },
    })
    await flushPromises()
    const user = wrapper.find('[data-testid="topbar-user"]')
    expect(user.exists()).toBe(true)
    expect(user.text()).toBe('小明 您好')
  })

  it('user 為 null 時不渲染 topbar-user', async () => {
    const w = await mountTopbar()
    expect(useAuthStore().user).toBeNull()
    expect(w.find('[data-testid="app-topbar"]').exists()).toBe(true)
    expect(w.find('[data-testid="topbar-user"]').exists()).toBe(false)
  })

  it('點擊 topbar-logout 呼叫 logoutWithRedirect 一次', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore()
    const spy = vi.spyOn(auth, 'logoutWithRedirect').mockResolvedValue(undefined)
    wrapper = mount(AppTopbar, {
      global: { plugins: [pinia], stubs: { SubjectSwitcher: true, SpeedTest: true, ClientOnly: true } },
    })
    await flushPromises()
    await wrapper.find('[data-testid="topbar-logout"]').trigger('click')
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it('掛載時通知與公告暫存的 backgroundInit 各被呼叫一次', async () => {
    await mountTopbar()
    expect(notificationCache.backgroundInit).toHaveBeenCalledTimes(1)
    expect(announcementCache.backgroundInit).toHaveBeenCalledTimes(1)
  })
})
