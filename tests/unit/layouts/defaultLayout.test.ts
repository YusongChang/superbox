import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import DefaultLayout from '~/layouts/default.vue'
import { useUiStore } from '~/stores/ui'
import { useAuthStore } from '~/stores/auth'

// 外殼元件換成最小替身：無論版面以自動匯入或明確匯入引用，都會套用到同一個檔案
vi.mock('~/components/shell/AppTopbar.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'AppTopbar',
      props: { menuAlwaysVisible: { type: Boolean, default: false } },
      setup: () => () =>
        h('div', { 'data-testid': 'app-topbar' }, [h('button', { 'data-testid': 'topbar-menu' })]),
    }),
  }
})
vi.mock('~/components/shell/AppSidebar.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'AppSidebar',
      props: { variant: { type: String, default: 'rail' } },
      emits: ['navigate'],
      setup: (props, { emit }) => () =>
        h('nav', { 'data-testid': 'sidebar-stub', 'data-variant': props.variant, onClick: () => emit('navigate') }),
    }),
  }
})

// useDialogQuery 由 3A 實作，這裡只確認版面有呼叫它
const { useDialogQuery } = vi.hoisted(() => ({ useDialogQuery: vi.fn() }))
vi.mock('~/composables/useDialogQuery', () => ({ useDialogQuery }))

// 兩個彈窗元件換成最小替身（各自的行為另有測試）
vi.mock('~/components/shell/AnnouncementsDialog.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'AnnouncementsDialog',
      setup: () => () => h('div', { 'data-testid': 'announcements-dialog-stub' }),
    }),
  }
})
vi.mock('~/components/shell/NotificationsDialog.vue', async () => {
  const { defineComponent, h } = await import('vue')
  return {
    default: defineComponent({
      name: 'NotificationsDialog',
      setup: () => () => h('div', { 'data-testid': 'notifications-dialog-stub' }),
    }),
  }
})

// PrimeVue Drawer：永遠渲染內容，才能檢查抽屜裡的側邊欄
const DrawerStub = defineComponent({
  name: 'Drawer',
  props: { visible: Boolean, header: String, position: String, blockScroll: Boolean },
  setup(props, { slots }) {
    return () =>
      h(
        'div',
        {
          'data-testid': 'drawer-stub',
          'data-visible': String(props.visible),
          'data-block-scroll': String(props.blockScroll),
          'data-header': props.header,
        },
        slots.default?.(),
      )
  },
})

// 看課頁有 auth 中介層，真的導頁會被轉走；只替換 useRoute（替換 useRouter 會讓 Nuxt 啟動出錯），
// 由測試設定 path / fullPath
mockNuxtImport('useRoute', async () => {
  const { reactive } = await import('vue')
  const state = reactive({ path: '/myCourses', fullPath: '/myCourses', params: {} })
  return () => state
})

const setRoute = (path: string) => {
  const route = useRoute()
  route.path = path
  route.fullPath = path
}

const originalMatchMedia = window.matchMedia

describe('layouts/default', () => {
  let wrapper: VueWrapper | undefined
  let listeners: Array<(e: { matches: boolean }) => void>
  const theater = () => useState<boolean>('theater-mode', () => false)

  const mountLayout = async (setup?: () => void) => {
    const pinia = createPinia()
    setActivePinia(pinia)
    setup?.()
    const w = mount(DefaultLayout, {
      slots: { default: '<p data-testid="slot-content">內容</p>' },
      attachTo: document.body,
      global: { plugins: [pinia], stubs: { Drawer: DrawerStub } },
    })
    wrapper = w
    await flushPromises()
    return { w, ui: useUiStore() }
  }

  beforeEach(async () => {
    theater().value = false
    listeners = []
    useDialogQuery.mockClear()
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: false,
        media: '(max-width: 768px)',
        addEventListener: (_type: string, fn: (e: { matches: boolean }) => void) => listeners.push(fn),
        removeEventListener: (_type: string, fn: (e: { matches: boolean }) => void) => {
          listeners = listeners.filter((l) => l !== fn)
        },
        addListener: (fn: (e: { matches: boolean }) => void) => listeners.push(fn),
        removeListener: (fn: (e: { matches: boolean }) => void) => {
          listeners = listeners.filter((l) => l !== fn)
        },
      })),
    )
    window.matchMedia = globalThis.matchMedia
    setRoute('/myCourses')
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
    theater().value = false
    vi.unstubAllGlobals()
    window.matchMedia = originalMatchMedia
    vi.restoreAllMocks()
  })

  it('一般狀態：有 shell-rail 與 shell-footer，根元素沒有 is-theater，內容插槽有渲染', async () => {
    const { w } = await mountLayout()
    const root = w.find('[data-testid="app-shell"]')
    expect(root.exists()).toBe(true)
    expect(root.classes()).not.toContain('is-theater')
    expect(w.find('[data-testid="shell-rail"]').exists()).toBe(true)
    expect(w.find('[data-testid="shell-footer"]').exists()).toBe(true)
    expect(w.find('main.layout-main [data-testid="slot-content"]').exists()).toBe(true)
    expect(w.find('main.layout-main').classes()).not.toContain('fluid-width')
    expect(w.findComponent({ name: 'AppTopbar' }).props('menuAlwaysVisible')).toBe(false)
  })

  it('一般狀態：rail 內是 rail 版側邊欄，抽屜內是 drawer 版側邊欄', async () => {
    const { w } = await mountLayout()
    const rail = w.find('[data-testid="shell-rail"] [data-testid="sidebar-stub"]')
    expect(rail.attributes('data-variant')).toBe('rail')
    const drawer = w.find('[data-testid="drawer-stub"] [data-testid="sidebar-stub"]')
    expect(drawer.attributes('data-variant')).toBe('drawer')
  })

  it('劇院模式：沒有 shell-rail 與 shell-footer，根元素有 is-theater，頂部列與主要內容滿版', async () => {
    theater().value = true
    const { w } = await mountLayout()
    expect(w.find('[data-testid="shell-rail"]').exists()).toBe(false)
    expect(w.find('[data-testid="shell-footer"]').exists()).toBe(false)
    expect(w.find('[data-testid="app-shell"]').classes()).toContain('is-theater')
    expect(w.findComponent({ name: 'AppTopbar' }).props('menuAlwaysVisible')).toBe(true)
    expect(w.find('main.layout-main').classes()).toContain('fluid-width')
  })

  it('執行中切換劇院模式，版面隨之更新', async () => {
    const { w } = await mountLayout()
    expect(w.find('[data-testid="shell-rail"]').exists()).toBe(true)
    theater().value = true
    await nextTick()
    expect(w.find('[data-testid="shell-rail"]').exists()).toBe(false)
    theater().value = false
    await nextTick()
    expect(w.find('[data-testid="shell-rail"]').exists()).toBe(true)
  })

  it('抽屜開啟時路由變更，isMobileNavOpen 變為假', async () => {
    const { ui } = await mountLayout()
    ui.isMobileNavOpen = true
    await nextTick()

    setRoute('/watch-history')
    await flushPromises()

    expect(ui.isMobileNavOpen).toBe(false)
  })

  it('路徑為 /courses/1001/SUB-A 時 app-shell 有 is-player-route，/myCourses 時沒有', async () => {
    setRoute('/courses/1001/SUB-A')
    expect(useRoute().path.startsWith('/courses/')).toBe(true)
    const { w } = await mountLayout()
    expect(w.find('[data-testid="app-shell"]').classes()).toContain('is-player-route')

    setRoute('/myCourses')
    await nextTick()
    expect(w.find('[data-testid="app-shell"]').classes()).not.toContain('is-player-route')
  })

  it('路徑為 /courses/1001/SUB-A 且非劇院模式時 layout-main 有 fluid-width，改為 /myCourses 後沒有', async () => {
    setRoute('/courses/1001/SUB-A')
    const { w } = await mountLayout()
    expect(theater().value).toBe(false)
    expect(w.find('main.layout-main').classes()).toContain('fluid-width')

    setRoute('/myCourses')
    await nextTick()
    expect(w.find('main.layout-main').classes()).not.toContain('fluid-width')
  })

  it('抽屜使用 block-scroll', async () => {
    const { w } = await mountLayout()
    expect(w.find('[data-testid="drawer-stub"]').attributes('data-block-scroll')).toBe('true')
  })

  it('已登入「王小明」時抽屜標題為「小明 您好」', async () => {
    const { w } = await mountLayout(() =>
      useAuthStore().setUser({ studentpid: '1', name: '王小明', depcode: '001', branch: 'Main' }),
    )
    expect(w.find('[data-testid="drawer-stub"]').attributes('data-header')).toBe('小明 您好')
  })

  it('未登入時抽屜標題為「功能選單」', async () => {
    const { w } = await mountLayout()
    expect(useAuthStore().user).toBeNull()
    expect(w.find('[data-testid="drawer-stub"]').attributes('data-header')).toBe('功能選單')
  })

  it('抽屜從開啟變為關閉後，焦點回到 topbar-menu', async () => {
    const { w, ui } = await mountLayout()
    const menu = w.find('[data-testid="topbar-menu"]').element as HTMLElement
    expect(menu).toBeTruthy()
    ui.isMobileNavOpen = true
    await nextTick()
    expect(document.activeElement).not.toBe(menu)

    ui.isMobileNavOpen = false
    await flushPromises()

    expect(document.activeElement).toBe(menu)
  })

  it('抽屜內側邊欄 emit navigate 時，isMobileNavOpen 變為假', async () => {
    const { w, ui } = await mountLayout()
    ui.isMobileNavOpen = true
    await nextTick()

    await w.find('[data-testid="drawer-stub"] [data-testid="sidebar-stub"]').trigger('click')

    expect(ui.isMobileNavOpen).toBe(false)
  })

  it('抽屜開啟時進入劇院模式，isMobileNavOpen 變為假', async () => {
    const { ui } = await mountLayout()
    ui.isMobileNavOpen = true
    await nextTick()

    theater().value = true
    await nextTick()
    await flushPromises()

    expect(ui.isMobileNavOpen).toBe(false)
  })

  it('isSidebarCollapsed 為真時進入再離開劇院模式，仍為真', async () => {
    const { ui } = await mountLayout()
    ui.isSidebarCollapsed = true

    theater().value = true
    await nextTick()
    expect(ui.isSidebarCollapsed).toBe(true)

    theater().value = false
    await nextTick()
    expect(ui.isSidebarCollapsed).toBe(true)
  })

  it('視窗由窄變寬時關閉抽屜（非劇院模式）', async () => {
    const { ui } = await mountLayout()
    expect(listeners.length).toBeGreaterThan(0)
    ui.isMobileNavOpen = true
    await nextTick()

    for (const fn of listeners) fn({ matches: false })
    await nextTick()

    expect(ui.isMobileNavOpen).toBe(false)
  })

  it('卸載時移除視窗寬度的監聽', async () => {
    const { w } = await mountLayout()
    expect(listeners.length).toBeGreaterThan(0)
    w.unmount()
    wrapper = undefined
    expect(listeners).toHaveLength(0)
  })

  it('版面掛載時 useDialogQuery 被呼叫一次', async () => {
    expect(useDialogQuery).not.toHaveBeenCalled()
    await mountLayout()
    expect(useDialogQuery).toHaveBeenCalledTimes(1)
  })

  it('版面掛載兩個彈窗元件，與抽屜同在 app-shell 內，且不在內容插槽的祖先鏈上', async () => {
    const { w } = await mountLayout()
    const shell = w.find('[data-testid="app-shell"]')
    expect(shell.find('[data-testid="announcements-dialog-stub"]').exists()).toBe(true)
    expect(shell.find('[data-testid="notifications-dialog-stub"]').exists()).toBe(true)
    expect(w.find('main.layout-main [data-testid="announcements-dialog-stub"]').exists()).toBe(false)
    expect(w.find('main.layout-main [data-testid="notifications-dialog-stub"]').exists()).toBe(false)
    expect(w.find('main.layout-main [data-testid="slot-content"]').exists()).toBe(true)
  })

  it('openDialog("notifications") 後 router 沒有被導向任何路徑，activeDialog 維持 notifications', async () => {
    const { ui } = await mountLayout()
    const push = vi.spyOn(useRouter(), 'push').mockResolvedValue(undefined)
    const replace = vi.spyOn(useRouter(), 'replace').mockResolvedValue(undefined)

    ui.openDialog('notifications')
    await flushPromises()

    expect(push).not.toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
    expect(ui.activeDialog).toBe('notifications')
  })

  it('openDialog("announcements") 後同樣不導頁（不會 push /announcements）', async () => {
    const { ui } = await mountLayout()
    const push = vi.spyOn(useRouter(), 'push').mockResolvedValue(undefined)

    ui.openDialog('announcements')
    await flushPromises()

    expect(push).not.toHaveBeenCalledWith('/announcements')
    expect(push).not.toHaveBeenCalled()
    expect(ui.activeDialog).toBe('announcements')
  })

  describe('彈窗開啟期間的鍵盤防護', () => {
    /** 在 target 上觸發 keydown，回傳 window 監聽器是否收到 */
    const reachesWindow = (target: EventTarget, key: string): boolean => {
      const spy = vi.fn()
      window.addEventListener('keydown', spy)
      try {
        target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
      } finally {
        window.removeEventListener('keydown', spy)
      }
      return spy.mock.calls.length > 0
    }

    it('activeDialog 為 null 時 body 上的 ArrowUp 會到達 window（對照組）', async () => {
      const { ui } = await mountLayout()
      expect(ui.activeDialog).toBeNull()
      expect(reachesWindow(document.body, 'ArrowUp')).toBe(true)
      expect(reachesWindow(document.body, ' ')).toBe(true)
    })

    it('openDialog 之後 ArrowUp 與空白鍵不會到達 window，Escape 仍會', async () => {
      const { ui } = await mountLayout()
      expect(reachesWindow(document.body, 'ArrowUp')).toBe(true)

      ui.openDialog('notifications')
      // 不等待任何更新：監聽器應立即生效
      expect(reachesWindow(document.body, 'ArrowUp')).toBe(false)
      expect(reachesWindow(document.body, ' ')).toBe(false)
      expect(reachesWindow(document.body, 'Escape')).toBe(true)
    })

    it('公告彈窗開啟時同樣攔截', async () => {
      const { ui } = await mountLayout()
      ui.openDialog('announcements')
      expect(reachesWindow(document.body, 'ArrowDown')).toBe(false)
      expect(reachesWindow(document.body, 'Escape')).toBe(true)
    })

    it('closeDialog 之後按鍵又會到達 window', async () => {
      const { ui } = await mountLayout()
      ui.openDialog('notifications')
      expect(reachesWindow(document.body, 'ArrowUp')).toBe(false)

      ui.closeDialog()
      expect(reachesWindow(document.body, 'ArrowUp')).toBe(true)
    })

    it('彈窗開啟時換成另一個彈窗，仍被攔截且關閉後完全移除（沒有殘留的重複監聽器）', async () => {
      const { ui } = await mountLayout()
      ui.openDialog('notifications')
      ui.openDialog('announcements')
      expect(reachesWindow(document.body, 'ArrowUp')).toBe(false)

      ui.closeDialog()
      expect(reachesWindow(document.body, 'ArrowUp')).toBe(true)
    })

    it('版面卸載後 activeDialog 為 null，且 body 上的 keydown 會到達 window（監聽器已移除）', async () => {
      const { w, ui } = await mountLayout()
      ui.openDialog('notifications')
      expect(reachesWindow(document.body, 'ArrowUp')).toBe(false)

      w.unmount()
      wrapper = undefined

      expect(ui.activeDialog).toBeNull()
      expect(reachesWindow(document.body, 'ArrowUp')).toBe(true)
    })
  })
})
