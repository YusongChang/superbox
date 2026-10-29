import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { mount, flushPromises, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import AppSidebar from '~/components/shell/AppSidebar.vue'
import { NAV_ITEMS } from '~/constants/navigation'
import { useUiStore } from '~/stores/ui'
import { useCurrentSubjectStore } from '~/stores/currentSubject'
import { useAuthStore } from '~/stores/auth'

// NuxtLink 以單純的 <a> 取代：class、aria-*、data-testid 與 click 由 Vue 自動穿透到根節點
// （click 先擋掉預設行為，避免 happy-dom 真的去導頁）
const NuxtLinkStub = defineComponent({
  name: 'NuxtLink',
  props: { to: { type: [String, Object], default: '' } },
  setup(props, { slots }) {
    return () =>
      h(
        'a',
        {
          href: typeof props.to === 'string' ? props.to : (props.to as { path?: string }).path,
          onClick: (e: Event) => e.preventDefault(),
        },
        slots.default?.(),
      )
  },
})

// 看課頁有 auth 中介層，未登入時 router.push 會被導走，所以只替換 useRoute，
// 由測試直接設定 path（不替換 useRouter，否則 Nuxt 啟動會出錯）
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

describe('AppSidebar', () => {
  let wrapper: VueWrapper | undefined

  /** 掛載前可先設定 store；掛載後等待 onMounted 旗標生效的下一次更新 */
  const mountSidebar = async (
    props: { variant?: 'rail' | 'drawer' } = {},
    preset?: (stores: {
      ui: ReturnType<typeof useUiStore>
      subject: ReturnType<typeof useCurrentSubjectStore>
    }) => void,
  ) => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const ui = useUiStore()
    const subject = useCurrentSubjectStore()
    preset?.({ ui, subject })
    const w = mount(AppSidebar, {
      props,
      global: { plugins: [pinia], stubs: { NuxtLink: NuxtLinkStub } },
    })
    wrapper = w
    await flushPromises()
    await nextTick()
    return { w, ui, subject }
  }

  beforeEach(() => {
    setRoute('/myCourses')
  })

  afterEach(() => {
    wrapper?.unmount()
    wrapper = undefined
  })

  const navLinks = (w: VueWrapper) => w.findAll('[data-testid^="nav-"]')

  it('渲染 10 個導覽項目，順序同 NAV_ITEMS', async () => {
    const { w } = await mountSidebar()
    expect(navLinks(w)).toHaveLength(10)
    expect(navLinks(w).map((l) => l.attributes('data-testid'))).toEqual(
      NAV_ITEMS.map((i) => `nav-${i.key}`),
    )
  })

  it('沒有「我的課程」項目：沒有 nav-my-courses，也沒有文字為「我的課程」的連結', async () => {
    const { w } = await mountSidebar()
    expect(w.find('[data-testid="nav-my-courses"]').exists()).toBe(false)
    expect(w.findAll('a').filter((a) => a.text().trim() === '我的課程')).toHaveLength(0)
    expect(w.text()).not.toContain('我的課程')
  })

  it('根元素為帶有 aria-label 的 nav', async () => {
    const { w } = await mountSidebar()
    const root = w.find('[data-testid="app-sidebar"]')
    expect(root.exists()).toBe(true)
    expect(root.element.tagName).toBe('NAV')
    expect(root.attributes('aria-label')).toBe('主要導覽')
  })

  it('路由為 /ai-history 時只有 nav-ai-history 有 is-active 與 aria-current', async () => {
    setRoute('/ai-history')
    const { w } = await mountSidebar()
    const active = navLinks(w).filter((l) => l.classes().includes('is-active'))
    expect(active.map((l) => l.attributes('data-testid'))).toEqual(['nav-ai-history'])
    const withAria = navLinks(w).filter((l) => l.attributes('aria-current') === 'page')
    expect(withAria.map((l) => l.attributes('data-testid'))).toEqual(['nav-ai-history'])
  })

  it('渲染「AI申論批改」項目，位於問答紀錄之後、學習報告之前，連到 /ai-essay', async () => {
    const { w } = await mountSidebar()
    const ids = navLinks(w).map((l) => l.attributes('data-testid'))
    expect(ids.indexOf('nav-ai-essay')).toBe(ids.indexOf('nav-ai-history') + 1)
    expect(ids.indexOf('nav-learning-report')).toBe(ids.indexOf('nav-ai-essay') + 1)
    const link = w.find('[data-testid="nav-ai-essay"]')
    expect(link.text()).toContain('AI申論批改')
    expect(link.attributes('href')).toBe('/ai-essay')
  })

  it.each(['/ai-essay', '/ai-essay/5'])(
    '路由為 %s 時只有 nav-ai-essay 有 is-active 與 aria-current',
    async (path) => {
      setRoute(path)
      const { w } = await mountSidebar()
      const active = navLinks(w).filter((l) => l.classes().includes('is-active'))
      expect(active.map((l) => l.attributes('data-testid'))).toEqual(['nav-ai-essay'])
      const withAria = navLinks(w).filter((l) => l.attributes('aria-current') === 'page')
      expect(withAria.map((l) => l.attributes('data-testid'))).toEqual(['nav-ai-essay'])
    },
  )

  it.each([
    ['/quiz-history', 'nav-quiz-history'],
    ['/my-notes', 'nav-my-notes'],
    ['/feedback-history', 'nav-feedback-history'],
    ['/opinions', 'nav-opinions'],
  ])('路由為 %s 時只有 %s 有 is-active 與 aria-current', async (path, testid) => {
    setRoute(path)
    const { w } = await mountSidebar()
    const active = navLinks(w).filter((l) => l.classes().includes('is-active'))
    expect(active.map((l) => l.attributes('data-testid'))).toEqual([testid])
    const withAria = navLinks(w).filter((l) => l.attributes('aria-current') === 'page')
    expect(withAria.map((l) => l.attributes('data-testid'))).toEqual([testid])
  })

  it('渲染「測驗紀錄」「我的筆記」「問題回饋」「意見反映」，依序排在學習報告之後', async () => {
    const { w } = await mountSidebar()
    const ids = navLinks(w).map((l) => l.attributes('data-testid'))
    const start = ids.indexOf('nav-learning-report') + 1
    expect(ids.slice(start, start + 4)).toEqual([
      'nav-quiz-history',
      'nav-my-notes',
      'nav-feedback-history',
      'nav-opinions',
    ])
    expect(w.find('[data-testid="nav-quiz-history"]').text()).toContain('測驗紀錄')
    expect(w.find('[data-testid="nav-my-notes"]').text()).toContain('我的筆記')
    expect(w.find('[data-testid="nav-feedback-history"]').text()).toContain('問題回饋')
    expect(w.find('[data-testid="nav-opinions"]').text()).toContain('意見反映')
  })

  it('路由為 /courses/1001/SUB-A 時 nav-player 被選中', async () => {
    setRoute('/courses/1001/SUB-A')
    expect(useRoute().path.startsWith('/courses/')).toBe(true)
    const { w } = await mountSidebar()
    const player = w.find('[data-testid="nav-player"]')
    expect(player.classes()).toContain('is-active')
    expect(player.attributes('aria-current')).toBe('page')
    expect(w.find('[data-testid="nav-watch-history"]').classes()).not.toContain('is-active')
  })

  it('未選定科目時 nav-player 連到 /myCourses', async () => {
    const { w } = await mountSidebar()
    expect(w.find('[data-testid="nav-player"]').attributes('href')).toBe('/myCourses')
  })

  it('選定科目並掛載後，nav-player 連到該科目的看課頁', async () => {
    const { w } = await mountSidebar({}, ({ subject }) => subject.setCurrent('1001', 'SUB-A'))
    expect(w.find('[data-testid="nav-player"]').attributes('href')).toBe('/courses/1001/SUB-A')
  })

  it('掛載後才選定科目，nav-player 也會更新', async () => {
    const { w, subject } = await mountSidebar()
    subject.setCurrent('1001', 'SUB-A')
    await nextTick()
    expect(w.find('[data-testid="nav-player"]').attributes('href')).toBe('/courses/1001/SUB-A')
  })

  it('其餘導覽項目連到各自的 to', async () => {
    const { w } = await mountSidebar()
    for (const item of NAV_ITEMS.filter((i) => i.key !== 'player')) {
      expect(w.find(`[data-testid="nav-${item.key}"]`).attributes('href')).toBe(item.to)
    }
  })

  it('rail 版有 sidebar-toggle，點擊後收合並加上 is-collapsed，再點擊則展開', async () => {
    const { w, ui } = await mountSidebar({ variant: 'rail' })
    const root = w.find('[data-testid="app-sidebar"]')
    const toggle = w.find('[data-testid="sidebar-toggle"]')
    expect(toggle.exists()).toBe(true)
    expect(ui.isSidebarCollapsed).toBe(false)
    expect(root.classes()).not.toContain('is-collapsed')
    expect(toggle.attributes('aria-label')).toBe('收合選單')

    await toggle.trigger('click')

    expect(ui.isSidebarCollapsed).toBe(true)
    expect(root.classes()).toContain('is-collapsed')
    expect(toggle.attributes('aria-label')).toBe('展開選單')

    await toggle.trigger('click')

    expect(ui.isSidebarCollapsed).toBe(false)
    expect(root.classes()).not.toContain('is-collapsed')
  })

  it('預設 variant 為 rail', async () => {
    const { w } = await mountSidebar()
    expect(w.find('[data-testid="sidebar-toggle"]').exists()).toBe(true)
  })

  it('rail 版在 store 本來就是收合時，掛載後帶有 is-collapsed', async () => {
    const { w } = await mountSidebar({}, ({ ui }) => {
      ui.isSidebarCollapsed = true
    })
    expect(w.find('[data-testid="app-sidebar"]').classes()).toContain('is-collapsed')
  })

  it('drawer 版沒有 sidebar-toggle，即使 store 為收合也沒有 is-collapsed', async () => {
    const { w, ui } = await mountSidebar({ variant: 'drawer' }, ({ ui }) => {
      ui.isSidebarCollapsed = true
    })
    expect(ui.isSidebarCollapsed).toBe(true)
    expect(w.find('[data-testid="sidebar-toggle"]').exists()).toBe(false)
    expect(w.find('[data-testid="app-sidebar"]').classes()).not.toContain('is-collapsed')
  })

  describe('問候語', () => {
    const setName = (name: string) => () =>
      useAuthStore().setUser({ studentpid: '1', name, depcode: '001', branch: 'Main' })

    it('rail 版：user.name 為「王小明」時 sidebar-greeting 顯示「小明 您好」', async () => {
      const { w } = await mountSidebar({ variant: 'rail' }, setName('王小明'))
      const greeting = w.find('[data-testid="sidebar-greeting"]')
      expect(greeting.exists()).toBe(true)
      expect(greeting.text()).toBe('小明 您好')
    })

    it('rail 版：沒有 user 時 sidebar-greeting 顯示「功能選單」', async () => {
      const { w } = await mountSidebar({ variant: 'rail' })
      expect(useAuthStore().user).toBeNull()
      expect(w.find('[data-testid="sidebar-greeting"]').text()).toBe('功能選單')
    })

    it('rail 版：user.name 為空字串時 sidebar-greeting 顯示「功能選單」', async () => {
      const { w } = await mountSidebar({ variant: 'rail' }, setName(''))
      expect(w.find('[data-testid="sidebar-greeting"]').text()).toBe('功能選單')
    })

    it('drawer 版沒有 sidebar-greeting', async () => {
      const { w } = await mountSidebar({ variant: 'drawer' }, setName('王小明'))
      expect(w.find('[data-testid="sidebar-greeting"]').exists()).toBe(false)
    })
  })

  it('點擊任一導覽項目都會 emit navigate', async () => {
    const { w } = await mountSidebar({ variant: 'drawer' })
    const links = navLinks(w)
    expect(links).toHaveLength(10)
    for (const [index, link] of links.entries()) {
      await link.trigger('click')
      expect(w.emitted('navigate')).toHaveLength(index + 1)
    }
  })
})
