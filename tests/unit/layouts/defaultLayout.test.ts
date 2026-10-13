import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import DefaultLayout from '~/layouts/default.vue'
import { useUiStore } from '~/stores/ui'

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

// PrimeVue Drawer：永遠渲染內容，才能檢查抽屜裡的側邊欄
const DrawerStub = defineComponent({
  name: 'Drawer',
  props: { visible: Boolean, header: String, position: String, blockScroll: Boolean },
  setup(props, { slots }) {
    return () => h('div', { 'data-testid': 'drawer-stub', 'data-visible': String(props.visible), 'data-block-scroll': String(props.blockScroll) }, slots.default?.())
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

  const mountLayout = async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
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

  it('抽屜使用 block-scroll', async () => {
    const { w } = await mountLayout()
    expect(w.find('[data-testid="drawer-stub"]').attributes('data-block-scroll')).toBe('true')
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

  // 波 2 暫時行為，波 3 移除：彈窗改由頂部列的真正彈窗取代後，這個轉接與測試一併刪除
  it('波 2 暫時行為，波 3 移除：openDialog 後導向 /notifications 並清掉 activeDialog', async () => {
    const { ui } = await mountLayout()
    const push = vi.spyOn(useRouter(), 'push').mockResolvedValue(undefined)

    ui.openDialog('notifications')
    await flushPromises()

    expect(push).toHaveBeenCalledWith('/notifications')
    expect(ui.activeDialog).toBeNull()
  })
})
